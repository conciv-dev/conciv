import {Effect, Exit, Scope} from 'effect'
import {Socket} from 'effect/socket'
import {
  makeEngineConnection,
  normalizeApiBase,
  type EngineConnection,
  type EngineConnectionSetup,
} from './engine-connection.js'
import {defaultEngineConnectionTimings, type EngineConnectionTimings} from './engine-connection-machine.js'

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
export {
  engineTokenStorageKey,
  engineUnreachable,
  isEngineUnreachable,
  normalizeApiBase,
  trustedAgain,
  type EngineConnection,
  type EngineConnectionSetup,
  type EngineTokenSource,
  type EngineTrust,
  type EngineUnreachable,
  type ReachabilityListener,
  type PageSource,
  type RpcClientContext,
  type SessionAccessor,
  type TrustListener,
} from './engine-connection.js'

export type BrowserEngineConnection = EngineConnection & {readonly dispose: () => void}

export type BrowserEngineConnectionOptions = Omit<EngineConnectionSetup, 'timings'> & {
  readonly timings?: Partial<EngineConnectionTimings>
}

export function makeBrowserEngineConnection(
  apiBase: string,
  options: BrowserEngineConnectionOptions = {},
): BrowserEngineConnection {
  const scope = Scope.makeUnsafe()
  const connection = Effect.runSync(
    makeEngineConnection(normalizeApiBase(apiBase), {
      ...options,
      timings: {...defaultEngineConnectionTimings, ...options.timings},
    }).pipe(Scope.provide(scope), Effect.provide(Socket.layerWebSocketConstructorGlobal)),
  )
  return {
    ...connection,
    dispose: () => {
      Effect.runFork(Scope.close(scope, Exit.void))
    },
  }
}
