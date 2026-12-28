import type {BaseContext} from '@conciv/frontend-plugin-api'
import {pageErrors} from '../errors/errors.js'
import {makeV1Introspector} from './adapter-v1.js'
import {makeV2Introspector} from './adapter-v2.js'
import {detectSolidHost} from './detect.js'
import type {SolidHost, SolidIntrospector} from './types.js'

const OWNER_BUFFER_CAP = 5_000

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isOwnerHook = (value: unknown): value is (owner: unknown) => void => typeof value === 'function'

function readDev(mod: unknown): Record<string, unknown> | null {
  if (!isRecord(mod)) return null
  const dev = mod.DEV
  return isRecord(dev) ? dev : null
}

function bufferOwners(hooks: Record<string, unknown>, hook: 'afterCreateOwner' | 'onOwner'): unknown[] {
  const owners: unknown[] = []
  const previous = hooks[hook]
  hooks[hook] = (owner: unknown) => {
    owners.push(owner)
    if (owners.length > OWNER_BUFFER_CAP) owners.shift()
    if (isOwnerHook(previous)) previous(owner)
  }
  return owners
}

export type SolidConnection = {readonly introspector: SolidIntrospector; readonly major: 1 | 2}

export async function connectSolid(host: SolidHost): Promise<SolidConnection> {
  const mod: unknown = await import(host.url)
  const dev = readDev(mod)
  const hooks = dev === null ? null : dev.hooks
  if (dev === null || !isRecord(hooks)) throw pageErrors.SOLID_DEV_UNAVAILABLE()
  if (typeof dev.getChildren === 'function') {
    return {introspector: makeV2Introspector(mod, bufferOwners(hooks, 'onOwner')), major: 2}
  }
  if (typeof dev.writeSignal !== 'function') throw pageErrors.SOLID_READ_UNAVAILABLE()
  return {introspector: makeV1Introspector(mod, bufferOwners(hooks, 'afterCreateOwner')), major: 1}
}

export async function connectDetectedSolid(
  log: BaseContext['log'],
): Promise<
  | {readonly kind: 'connected'; readonly introspector: SolidIntrospector; readonly major: 1 | 2}
  | {readonly kind: 'no-solid'}
  | {readonly kind: 'no-dev'}
> {
  const detected = detectSolidHost()
  if (detected.kind === 'no-solid') return {kind: 'no-solid'}
  try {
    const {introspector, major} = await connectSolid(detected.host)
    return {kind: 'connected', introspector, major}
  } catch (error) {
    log.warn({message: 'a Solid module was served but it exposes no dev surface', url: detected.host.url, cause: error})
    return {kind: 'no-dev'}
  }
}
