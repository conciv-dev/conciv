import {Effect, Exit, Scope} from 'effect'
import {Socket} from 'effect/socket'
import {SOCKET_PAGE_HREF_MAX_LENGTH, SOCKET_PAGE_TITLE_MAX_LENGTH, type SocketPage} from '@conciv/protocol'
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

const MAGIC_LINK_PARAM = 'conciv_otp'

export type BrowserEngineConnection = EngineConnection & {readonly dispose: () => void}

export type BrowserEngineConnectionOptions = {
  readonly token?: string
  readonly tokenSource?: EngineTokenSource
  readonly timings?: Partial<EngineConnectionTimings>
  readonly page?: PageSource
}

function currentPage(): SocketPage | undefined {
  if (typeof location === 'undefined' || typeof document === 'undefined') return undefined
  return {
    href: `${location.origin}${location.pathname}`.slice(0, SOCKET_PAGE_HREF_MAX_LENGTH),
    title: document.title.slice(0, SOCKET_PAGE_TITLE_MAX_LENGTH),
  }
}

function magicLinkFragment(url: URL): URLSearchParams {
  return new URLSearchParams(url.hash.replace(/^#/, ''))
}

function linkedCode(): string | undefined {
  return magicLinkFragment(new URL(location.href)).get(MAGIC_LINK_PARAM) ?? undefined
}

export function readMagicLinkCode(): string | undefined {
  if (typeof location === 'undefined') return undefined
  return linkedCode() ?? window.__CONCIV_LOGIN_CODE__
}

function stateNextRouterSyncs(state: unknown): unknown {
  if (typeof state !== 'object' || state === null || !('__NA' in state)) return state
  const {__NA: _routerMark, ...rest} = state
  return rest
}

export function forgetMagicLinkCode(): void {
  if (typeof location === 'undefined') return
  delete window.__CONCIV_LOGIN_CODE__
  if (linkedCode() === undefined) return
  const url = new URL(location.href)
  const fragment = magicLinkFragment(url)
  fragment.delete(MAGIC_LINK_PARAM)
  url.hash = fragment.toString()
  history.replaceState(stateNextRouterSyncs(history.state), '', url.href)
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
      options.page ?? currentPage,
    ).pipe(Scope.provide(scope), Effect.provide(Socket.layerWebSocketConstructorGlobal)),
  )
  return {
    ...connection,
    dispose: () => {
      Effect.runFork(Scope.close(scope, Exit.void))
    },
  }
}

declare global {
  interface Window {
    __CONCIV_LOGIN_CODE__?: string
  }
}
