import type {BaseContext} from '@conciv/frontend-plugin-api'
import {pageErrors} from '../errors/errors.js'
import {makeV1Introspector} from './adapter-v1.js'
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

function bufferOwners(hooks: Record<string, unknown>): unknown[] {
  const owners: unknown[] = []
  const previous = hooks.afterCreateOwner
  hooks.afterCreateOwner = (owner: unknown) => {
    owners.push(owner)
    if (owners.length > OWNER_BUFFER_CAP) owners.shift()
    if (isOwnerHook(previous)) previous(owner)
  }
  return owners
}

export async function connectSolid(host: SolidHost): Promise<SolidIntrospector> {
  const mod: unknown = await import(host.url)
  const dev = readDev(mod)
  const hooks = dev === null ? null : dev.hooks
  if (dev === null || !isRecord(hooks)) throw pageErrors.SOLID_DEV_UNAVAILABLE()
  if (typeof dev.writeSignal !== 'function') throw pageErrors.SOLID_READ_UNAVAILABLE()
  return makeV1Introspector(mod, bufferOwners(hooks))
}

export async function connectDetectedSolid(
  log: BaseContext['log'],
): Promise<
  | {readonly kind: 'connected'; readonly introspector: SolidIntrospector}
  | {readonly kind: 'no-solid'}
  | {readonly kind: 'module-not-served'; readonly resources: number}
> {
  const detected = detectSolidHost()
  if (detected.kind === 'no-solid') return {kind: 'no-solid'}
  if (detected.kind === 'module-not-served') {
    log.warn({message: 'the page runs a dev Solid but its module was not served', resources: detected.resources})
    return {kind: 'module-not-served', resources: detected.resources}
  }
  return {kind: 'connected', introspector: await connectSolid(detected.host)}
}
