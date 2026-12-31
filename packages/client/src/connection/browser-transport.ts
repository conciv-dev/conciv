import {normalizeApiBase} from './engine-token.js'
import {defaultEngineConnectionTimings, type EngineConnectionTimings} from './engine-connection-machine.js'
import {type BrowserEngineConnection, type EngineConnectionSetup, makeEngineConnection} from './engine-connection.js'

export {
  createConnectionState,
  defaultEngineConnectionTimings,
  REVOKED_SOCKET_CLOSE_CODE,
  transitionConnection,
  type ConnectionEvent,
  type ConnectionState,
  type EngineConnectionTimings,
  type TrustStatus,
} from './engine-connection-machine.js'
export {engineTokenStorageKey, normalizeApiBase, type EngineTokenSource} from './engine-token.js'
export {engineUnreachable, isEngineUnreachable, type EngineUnreachable} from './engine-unreachable.js'
export {trustedAgain, type EngineTrust, type TrustListener} from './engine-trust.js'
export type {RpcClientContext} from './engine-link.js'
export type {ReachabilityListener} from './engine-connection-state.js'
export {
  type BrowserEngineConnection,
  type EngineConnection,
  type EngineConnectionSetup,
  type PageSource,
  type SessionAccessor,
} from './engine-connection.js'

export type BrowserEngineConnectionOptions = Omit<EngineConnectionSetup, 'timings'> & {
  readonly timings?: Partial<EngineConnectionTimings>
}

export function makeBrowserEngineConnection(
  apiBase: string,
  options: BrowserEngineConnectionOptions = {},
): BrowserEngineConnection {
  return makeEngineConnection(normalizeApiBase(apiBase), {
    ...options,
    timings: {...defaultEngineConnectionTimings, ...options.timings},
  })
}
