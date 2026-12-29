import {DEV as WIDGET_DEV} from 'solid-js'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import {pageErrors} from '../errors/errors.js'
import {makeV1Introspector} from './adapter-v1.js'
import {makeV2Introspector} from './adapter-v2.js'
import {detectSolidHost, servedByThisOrigin} from './detect.js'
import type {SolidHost, SolidIntrospector} from './types.js'

const OWNER_BUFFER_CAP = 5_000

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isOwnerHook = (value: unknown): value is (owner: unknown) => void => typeof value === 'function'

const isDisposedReader = (value: unknown): value is (owner: Record<string, unknown>) => unknown =>
  typeof value === 'function'

type OwnerGone = (owner: unknown) => boolean

type OwnerBuffer = {readonly live: () => readonly unknown[]; readonly dispose: () => void}

function readDev(mod: unknown): Record<string, unknown> | null {
  if (!isRecord(mod)) return null
  const dev = mod.DEV
  return isRecord(dev) ? dev : null
}

const entryCount = (owner: Record<string, unknown>, key: string): number => {
  const held = owner[key]
  return Array.isArray(held) ? held.length : 0
}

const linkedByParent = (owner: Record<string, unknown>): boolean => {
  const parent = owner['owner']
  if (!isRecord(parent)) return false
  const owned = parent['owned']
  return Array.isArray(owned) && owned.includes(owner)
}

const goneOnV1: OwnerGone = (owner) => {
  if (!isRecord(owner)) return true
  if (linkedByParent(owner)) return false
  return entryCount(owner, 'owned') === 0 && entryCount(owner, 'tOwned') === 0 && entryCount(owner, 'cleanups') === 0
}

function goneOnV2(mod: unknown): OwnerGone | null {
  const reader = isRecord(mod) ? mod['isDisposed'] : undefined
  if (!isDisposedReader(reader)) return null
  return (owner) => !isRecord(owner) || reader(owner) === true
}

const keptForever: OwnerGone = () => false

const NO_DISPOSAL_SIGNAL =
  'this Solid 2 build exposes no isDisposed, so every owner the page plugin captures is kept for the life of the page'

function compact(owners: unknown[], gone: OwnerGone): number {
  let kept = 0
  for (const owner of owners) if (!gone(owner)) owners[kept++] = owner
  owners.length = kept
  return kept
}

function bufferOwners(
  hooks: Record<string, unknown>,
  hook: 'afterCreateOwner' | 'onOwner',
  gone: OwnerGone,
): OwnerBuffer {
  const owners: unknown[] = []
  const held = {buffering: true, sweepAt: OWNER_BUFFER_CAP}
  const previous = hooks[hook]
  const wrapper = (owner: unknown) => {
    if (held.buffering) {
      owners.push(owner)
      if (owners.length > held.sweepAt) held.sweepAt = Math.max(OWNER_BUFFER_CAP, compact(owners, gone) * 2)
    }
    if (isOwnerHook(previous)) previous(owner)
  }
  hooks[hook] = wrapper
  return {
    live: () => owners.filter((owner) => !gone(owner)),
    dispose: () => {
      held.buffering = false
      owners.length = 0
      if (hooks[hook] === wrapper) hooks[hook] = previous
    },
  }
}

export type SolidConnection = {
  readonly introspector: SolidIntrospector
  readonly major: 1 | 2
  readonly dispose: () => void
}

async function importHostModule(host: SolidHost): Promise<unknown> {
  if (!servedByThisOrigin(host.url)) throw pageErrors.SOLID_FOREIGN_MODULE({url: host.url})
  const mod: unknown = await import(/* webpackIgnore: true */ /* @vite-ignore */ host.url)
  return mod
}

const isWidgetsOwn = (mod: unknown): boolean => isRecord(WIDGET_DEV) && readDev(mod) === WIDGET_DEV

async function hostApartFromWidget(detected: {host: SolidHost; alternates: readonly SolidHost[]}): Promise<SolidHost> {
  for (const candidate of [detected.host, ...detected.alternates]) {
    const mod = await importHostModule(candidate).catch(() => null)
    if (mod !== null && !isWidgetsOwn(mod)) return candidate
  }
  return detected.host
}

export async function connectSolid(host: SolidHost, log: BaseContext['log']): Promise<SolidConnection> {
  const mod: unknown = await importHostModule(host)
  const dev = readDev(mod)
  const hooks = dev === null ? null : dev.hooks
  if (dev === null || !isRecord(hooks)) throw pageErrors.SOLID_DEV_UNAVAILABLE()
  if (typeof dev.getChildren === 'function') {
    const gone = goneOnV2(mod)
    if (gone === null) log.warn({message: NO_DISPOSAL_SIGNAL, url: host.url})
    const buffer = bufferOwners(hooks, 'onOwner', gone ?? keptForever)
    return {introspector: makeV2Introspector(mod, buffer.live), major: 2, dispose: buffer.dispose}
  }
  if (typeof dev.writeSignal !== 'function') throw pageErrors.SOLID_READ_UNAVAILABLE()
  const buffer = bufferOwners(hooks, 'afterCreateOwner', goneOnV1)
  return {introspector: makeV1Introspector(mod, buffer.live), major: 1, dispose: buffer.dispose}
}

export async function connectDetectedSolid(log: BaseContext['log']): Promise<
  | {
      readonly kind: 'connected'
      readonly introspector: SolidIntrospector
      readonly major: 1 | 2
      readonly dispose: () => void
    }
  | {readonly kind: 'no-solid'}
  | {readonly kind: 'no-dev'}
> {
  const detected = detectSolidHost()
  if (detected.kind === 'no-solid') return {kind: 'no-solid'}
  const host = await hostApartFromWidget(detected)
  try {
    const {introspector, major, dispose} = await connectSolid(host, log)
    return {kind: 'connected', introspector, major, dispose}
  } catch (error) {
    log.warn({message: 'a Solid module was served but it exposes no dev surface', url: host.url, cause: error})
    return {kind: 'no-dev'}
  }
}
