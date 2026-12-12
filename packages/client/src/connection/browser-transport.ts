import {Effect, Exit, Scope} from 'effect'
import {Socket} from 'effect/socket'
import {SOCKET_PAGE_HREF_MAX_LENGTH, SOCKET_PAGE_TITLE_MAX_LENGTH, type SocketPage} from '@conciv/protocol'
import type {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {
  makeEngineConnection,
  type EngineConnection,
  type EngineTokenSource,
  type PageSource,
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
  engineUnreachable,
  isEngineUnreachable,
  trustedAgain,
  type EngineConnection,
  type EngineTokenSource,
  type EngineTrust,
  type EngineUnreachable,
  type ReachabilityListener,
  type RpcClientContext,
  type SessionAccessor,
  type TrustListener,
} from './engine-connection.js'

export type BrowserEngineConnection = EngineConnection & {readonly dispose: () => void}

export type BrowserEngineConnectionOptions = {
  readonly token?: string
  readonly tokenSource?: EngineTokenSource
  readonly timings?: Partial<EngineConnectionTimings>
  readonly page?: PageSource
  readonly browserTab?: BrowserTabId
}

function currentPage(tab: BrowserTabId | undefined): SocketPage | undefined {
  if (tab === undefined || typeof location === 'undefined' || typeof document === 'undefined') return undefined
  return {
    tab,
    href: `${location.origin}${location.pathname}`.slice(0, SOCKET_PAGE_HREF_MAX_LENGTH),
    title: document.title.slice(0, SOCKET_PAGE_TITLE_MAX_LENGTH),
    opener: navigator.webdriver ? 'agent' : 'user',
    loadedAt: Math.round(performance.timeOrigin),
  }
}

export function normalizeApiBase(apiBase: string): string {
  const url = new URL(apiBase === '' ? '/' : apiBase, typeof location === 'undefined' ? undefined : location.href)
  const path = url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname
  return `${url.origin}${path}`
}

export function makeBrowserEngineConnection(
  apiBase: string,
  options: BrowserEngineConnectionOptions = {},
): BrowserEngineConnection {
  const scope = Scope.makeUnsafe()
  const connection = Effect.runSync(
    makeEngineConnection(
      normalizeApiBase(apiBase),
      {...defaultEngineConnectionTimings, ...options.timings},
      options.token,
      options.tokenSource,
      options.page ?? (() => currentPage(options.browserTab)),
    ).pipe(Scope.provide(scope), Effect.provide(Socket.layerWebSocketConstructorGlobal)),
  )
  return {
    ...connection,
    dispose: () => {
      Effect.runFork(Scope.close(scope, Exit.void))
    },
  }
}
