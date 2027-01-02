import {Hono} from 'hono'
import {join} from 'node:path'
import type {EvlogError} from 'evlog'
import {os} from './api/rpc/mount.js'
import type {WSContext} from 'hono/ws'
import {handlerGen} from '@orpc/effect'
import {Log} from '@internal/log/effect'
import {engineErrors} from '@conciv/errors'
import {unwatchFile, watchFile} from 'node:fs'
import {Effect, FiberSet, Semaphore} from 'effect'
import type {EngineRuntime} from './lib/logging.js'
import type {ExchangeRefusal} from '@conciv/protocol'
import {WIDGET_PAGE_PATH} from './api/widget-page.js'
import {randomInt, timingSafeEqual} from 'node:crypto'
import {REVOKED_SOCKET_CLOSE_CODE} from '@conciv/client'
import {magicLinkUrl} from '@conciv/protocol/magic-link'
import {ensureStateDirectory} from '@conciv/home/state-dir'
import {corsMiddleware, type CorsVars} from './lib/cors.js'
import {type LogSettings, unit} from '@internal/log/server'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {browserGrantRequester} from '@conciv/protocol/schema/browser-grant'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM, type RpcContext, rpcHeader} from '@conciv/types/rpc-types'
import {
  type BrowserGrant,
  type BrowserRequester,
  grantBrowser,
  type GrantedBrowser,
  tokenHash,
  TRUSTED_BROWSERS_FILE,
  trustedBrowserEntries,
} from '@conciv/home/engine-trust'

export const AUTH_PROCEDURE_PATHS: readonly string[] = [
  '/rpc/auth/trust',
  '/rpc/auth/exchange',
  '/rpc/auth/requestCode',
]

export const OPEN_PATHS: readonly string[] = [
  '/health',
  '/preambles',
  ...AUTH_PROCEDURE_PATHS,
  WIDGET_PAGE_PATH,
  `${WIDGET_PAGE_PATH}/*`,
]

export const CODE_LIFETIME_MS = 5 * 60 * 1000
export const MAX_CODE_FAILURES = 5
const CODE_LENGTH = 6

export function isOpenPath(pathname: string): boolean {
  return OPEN_PATHS.some((open) => (open.endsWith('/*') ? pathname.startsWith(open.slice(0, -1)) : pathname === open))
}

export function connectToken(requestUrl: string): string | undefined {
  return new URL(requestUrl).searchParams.get(CONCIV_AUTH_TOKEN_QUERY_PARAM) ?? undefined
}

export function engineMcpUrl(origin: string, token: string): string {
  const url = new URL('/api/mcp', origin)
  url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  return url.href
}

export type ExchangeOutcome = 'trusted' | ExchangeRefusal

type IssuedCode = {code: string; expiresAt: number}

export type CodeStore = {
  issue: () => IssuedCode
  request: (requester: BrowserRequester, reissue: boolean) => {expiresAt: number}
  exchange: (code: string) => ExchangeOutcome
}

type CodeState = {code: string | null; expiresAt: number; failures: number}

function sameCode(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

function freshCode(): string {
  return randomInt(0, 10 ** CODE_LENGTH)
    .toString()
    .padStart(CODE_LENGTH, '0')
}

function box(lines: readonly string[]): string {
  const width = Math.max(...lines.map((line) => line.length))
  const rule = '─'.repeat(width + 2)
  return [`╭${rule}╮`, ...lines.map((line) => `│ ${line.padEnd(width)} │`), `╰${rule}╯`].join('\n')
}

export function loginBanner(code: string, expiresAt: number, requester: BrowserRequester): string {
  return box([
    'conciv: a browser asks to connect to this engine',
    `From:    ${requester.browser} at ${requester.origin}`,
    `Code:    ${code}`,
    `Link:    ${magicLinkUrl(requester.origin, code)}`,
    `Expires: ${new Date(expiresAt).toLocaleTimeString()}`,
  ])
}

export type LoginAnnouncement = {
  readonly code: string
  readonly expiresAt: number
  readonly requester: BrowserRequester
  readonly banner: string
}

export function makeCodeStore(deps: {
  now: () => number
  runtime: EngineRuntime
  announce: (announcement: LoginAnnouncement) => void
}): CodeStore {
  const state: CodeState = {code: null, expiresAt: 0, failures: 0}
  const live = (): string | null => (state.code !== null && deps.now() < state.expiresAt ? state.code : null)
  const discard = (): void => {
    state.code = null
    state.failures = 0
  }
  const issue = (): IssuedCode => {
    const code = freshCode()
    state.code = code
    state.expiresAt = deps.now() + CODE_LIFETIME_MS
    state.failures = 0
    return {code, expiresAt: state.expiresAt}
  }
  return {
    issue,
    request: (requester, reissue) => {
      if (!reissue && live() !== null) return {expiresAt: state.expiresAt}
      const issued = issue()
      deps.announce({...issued, requester, banner: loginBanner(issued.code, issued.expiresAt, requester)})
      deps.runtime.logInUnit(
        'login.request',
        Log.info('[core] a browser asked for a login code', {expiresAt: issued.expiresAt, requester}),
      )
      return {expiresAt: issued.expiresAt}
    },
    exchange: (code) => {
      const current = live()
      if (current === null) return 'expired'
      if (sameCode(code, current)) {
        discard()
        return 'trusted'
      }
      state.failures += 1
      if (state.failures < MAX_CODE_FAILURES) return 'mismatch'
      discard()
      return 'expired'
    },
  }
}

const BROWSERS: readonly [RegExp, string][] = [
  [/Edg\/(\d+)/, 'Edge'],
  [/Firefox\/(\d+)/, 'Firefox'],
  [/Chrome\/(\d+)/, 'Chrome'],
  [/Version\/(\d+)[^ ]* Safari/, 'Safari'],
]

const SYSTEMS: readonly [RegExp, string][] = [
  [/iPhone|iPad/, 'iOS'],
  [/Android/, 'Android'],
  [/Mac OS X/, 'macOS'],
  [/Windows/, 'Windows'],
  [/Linux/, 'Linux'],
]

export function describeBrowser(userAgent: string): string {
  const browser = BROWSERS.flatMap(([pattern, name]) => {
    const version = pattern.exec(userAgent)?.[1]
    return version === undefined ? [] : [`${name} ${version}`]
  })[0]
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1]
  if (browser === undefined) return userAgent === '' ? 'unknown client' : userAgent.slice(0, 60)
  return system === undefined ? browser : `${browser} | ${system}`
}

export type EngineSocket = Pick<WSContext, 'close'>

export type TrustedBrowsers = {
  has: (token: string) => boolean
  grant: (grant: BrowserGrant) => Effect.Effect<GrantedBrowser, EvlogError>
  hold: (socket: EngineSocket, held: {readonly token: string; readonly revoked: () => void}) => () => void
  close: () => void
}

type HeldSocket = {hash: string; revoked: () => void; expiry: ReturnType<typeof setTimeout> | null}

const TRUST_FILE_POLL_MS = 250

const trustedRows = Effect.fn('core.trustedRows')(function* (stateDir: string) {
  const entries = yield* trustedBrowserEntries(stateDir)
  return new Map(entries.map((entry) => [entry.hash, entry.expiresAt]))
}, Effect.provide(NodeFileSystem.layer))

function rowLives(rows: ReadonlyMap<string, number | null>, hash: string): boolean {
  const expiresAt = rows.get(hash)
  if (expiresAt === undefined) return false
  return expiresAt === null || Date.now() < expiresAt
}

export const watchTrustedBrowsers = Effect.fn('core.watchTrustedBrowsers')(function* (stateDir: string) {
  yield* ensureStateDirectory(stateDir).pipe(Effect.provide(NodeFileSystem.layer))
  const run = yield* FiberSet.makeRuntime<LogSettings.Interface>()
  const sockets = new Map<EngineSocket, HeldSocket>()
  const turns = Semaphore.makeUnsafe(1)
  const file = join(stateDir, TRUSTED_BROWSERS_FILE)
  const read = trustedRows(stateDir).pipe(
    Effect.tapError((cause) => {
      const fields = {stateDir, file, cause}
      return cause.cause instanceof SyntaxError
        ? Log.error('[core] the trusted browsers file could not be read because it contains invalid JSON', fields)
        : Log.error('[core] the trusted browsers file could not be read, denying access', fields)
    }),
    Effect.result,
  )
  let rows = yield* read
  const trusted = (hash: string) => rows._tag === 'Success' && rowLives(rows.success, hash)
  const reread = Effect.map(read, (next) => {
    rows = next
    return next
  })
  const letGo = (socket: EngineSocket, held: HeldSocket) => {
    if (sockets.get(socket) !== held) return
    sockets.delete(socket)
    if (held.expiry !== null) clearTimeout(held.expiry)
    held.revoked()
    socket.close(REVOKED_SOCKET_CLOSE_CODE, 'this browser is no longer trusted')
  }
  const closeRevoked = () => {
    run(
      turns.withPermit(reread).pipe(
        Effect.map((next) => {
          if (next._tag !== 'Success') return
          for (const [socket, held] of sockets) {
            if (rowLives(next.success, held.hash)) continue
            letGo(socket, held)
          }
        }),
        unit('login.trust-changed'),
      ),
    )
  }
  const close = () => {
    unwatchFile(file, closeRevoked)
    for (const held of sockets.values()) if (held.expiry !== null) clearTimeout(held.expiry)
    sockets.clear()
  }
  yield* Effect.acquireRelease(
    Effect.sync(() => watchFile(file, {interval: TRUST_FILE_POLL_MS, persistent: false}, closeRevoked)),
    () => Effect.sync(close),
  )
  return {
    has: (token) => trusted(tokenHash(token)),
    grant: (grant) =>
      grantBrowser(stateDir, grant).pipe(
        Effect.provide(NodeFileSystem.layer),
        Effect.tap(() => reread.pipe(Effect.flatMap(Effect.fromResult))),
        Effect.uninterruptible,
        turns.withPermit,
      ),
    hold: (socket, holding) => {
      const held: HeldSocket = {hash: tokenHash(holding.token), revoked: holding.revoked, expiry: null}
      if (!trusted(held.hash)) return () => {}
      sockets.set(socket, held)
      const expiresAt = rows._tag === 'Success' ? (rows.success.get(held.hash) ?? null) : null
      held.expiry =
        expiresAt === null ? null : setTimeout(() => letGo(socket, held), Math.max(expiresAt - Date.now(), 0))
      held.expiry?.unref()
      return () => {
        if (held.expiry !== null) clearTimeout(held.expiry)
        if (sockets.get(socket) === held) sockets.delete(socket)
      }
    },
    close,
  } satisfies TrustedBrowsers
})

const MAX_UNAUTHORIZED_PAGES = 32

export type UnauthorizedPage = BrowserTab

export type UnauthorizedPages = {
  watch: (read: () => UnauthorizedPage | null) => () => void
  list: () => UnauthorizedPage[]
}

function makeUnauthorizedPages(): UnauthorizedPages {
  const sockets = new Set<() => UnauthorizedPage | null>()
  return {
    watch: (read) => {
      sockets.add(read)
      return () => {
        sockets.delete(read)
      }
    },
    list: () =>
      [...sockets]
        .flatMap((read) => {
          const page = read()
          return page === null ? [] : [page]
        })
        .slice(0, MAX_UNAUTHORIZED_PAGES),
  }
}

export type ConnectionTrust = {
  trusts: (token: string | undefined) => boolean
  isEngine: (token: string | undefined) => boolean
  trustConnection: (
    socket: EngineSocket,
    held: {readonly token: string; readonly revoked: () => void},
  ) => (() => void) | null
  unauthorized: UnauthorizedPages
}

export function makeConnectionTrust(agentToken: string, browsers: TrustedBrowsers): ConnectionTrust {
  const isEngine = (token: string | undefined): boolean => token !== undefined && sameCode(token, agentToken)
  const trusts = (token: string | undefined): boolean => isEngine(token) || (token !== undefined && browsers.has(token))
  return {
    trusts,
    isEngine,
    trustConnection: (socket, held) => (trusts(held.token) ? browsers.hold(socket, held) : null),
    unauthorized: makeUnauthorizedPages(),
  }
}

function describeRequester(context: RpcContext): BrowserRequester {
  return {
    browser: describeBrowser(rpcHeader(context, 'user-agent') ?? ''),
    origin: context.callerOrigin ?? context.origin,
  }
}

export function makeAuthRouter(deps: {
  codes: CodeStore
  trust: ConnectionTrust
  browsers: TrustedBrowsers
  now: () => number
}) {
  return {
    trust: os.auth.trust.handler(
      handlerGen(function* ({input, context}) {
        return yield* Effect.sync(() => {
          const offered = input.token
          const trusted = offered !== undefined && deps.trust.trusts(offered)
          if (trusted) context.socket?.admit(offered)
          return {trusted}
        })
      }),
    ),
    exchange: os.auth.exchange.handler(
      handlerGen(function* ({input, context}) {
        const outcome = deps.codes.exchange(input.code)
        if (outcome === 'expired')
          yield* Effect.try({
            try: () => deps.codes.request(describeRequester(context), true),
            catch: (error) => error,
          }).pipe(
            Effect.catch((error) =>
              Log.error('[core] the login code that replaces an expired one could not be printed', {cause: error}),
            ),
          )
        if (outcome !== 'trusted') return {type: 'refused', reason: outcome}
        const granted = yield* deps.browsers.grant({...describeRequester(context), grantedAt: deps.now()})
        context.socket?.admit(granted.token)
        return {type: 'trusted', token: granted.token}
      }),
    ),
    requestCode: os.auth.requestCode.handler(
      handlerGen(function* ({input, context}) {
        return yield* Effect.try({
          try: () => deps.codes.request(describeRequester(context), input.reissue ?? false),
          catch: (error) => error,
        }).pipe(Effect.tapError((error) => Log.error('[core] a login code could not be printed', {cause: error})))
      }),
    ),
    issueCode: os.auth.issueCode.handler(
      handlerGen(function* ({context}) {
        if (!context.engineCaller) return yield* Effect.fail(engineErrors.FORBIDDEN())
        return yield* Effect.sync(() => deps.codes.issue())
      }),
    ),
    grantBrowser: os.auth.grantBrowser.handler(
      handlerGen(function* ({input, context}) {
        if (!context.engineCaller) return yield* Effect.fail(engineErrors.FORBIDDEN())
        return yield* deps.browsers.grant({...browserGrantRequester(input), grantedAt: deps.now()})
      }),
    ),
  }
}

export type AuthRouter = ReturnType<typeof makeAuthRouter>

export type GatedFetch<Env> = (request: Request, env?: Env) => Response | Promise<Response>

function refusal(
  allowedOrigins: readonly string[],
  version: (() => string | undefined) | undefined,
): Hono<{Variables: CorsVars}> {
  return new Hono<{Variables: CorsVars}>()
    .use(async (c, next) => {
      c.set('cors', {allowedOrigins: [...allowedOrigins]})
      await next()
    })
    .use(corsMiddleware(version))
    .all('*', (c) => c.json({message: 'unauthorized'}, 401))
}

function isSocketUpgrade(request: Request): boolean {
  return request.headers.get('upgrade')?.toLowerCase() === 'websocket'
}

export function makeEngineGate<Env>(opts: {
  fetch: GatedFetch<Env>
  trusts: (token: string | undefined) => boolean
  allowedOrigins: readonly string[]
  version?: () => string | undefined
  onTrusted?: () => void
}): GatedFetch<Env> {
  const refuse = refusal(opts.allowedOrigins, opts.version)
  return (request, env) => {
    if (isOpenPath(new URL(request.url).pathname)) return opts.fetch(request, env)
    if (request.method === 'OPTIONS') return refuse.fetch(request)
    const presented = connectToken(request.url)
    const trusted = opts.trusts(presented)
    if (!trusted && !isSocketUpgrade(request)) return refuse.fetch(request)
    if (trusted) opts.onTrusted?.()
    return opts.fetch(request, env)
  }
}
