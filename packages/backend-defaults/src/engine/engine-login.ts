import {randomInt, timingSafeEqual} from 'node:crypto'
import {handlerGen} from '@orpc/effect'
import {unwatchFile, watchFile} from 'node:fs'
import {join} from 'node:path'
import {Effect} from 'effect'
import {Hono} from 'hono'
import type {WSContext} from 'hono/ws'
import {REVOKED_SOCKET_CLOSE_CODE} from '@conciv/client'
import type {ExchangeRefusal} from '@conciv/protocol'
import {magicLinkUrl} from '@conciv/protocol/magic-link'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM, rpcHeader, type RpcContext} from '@conciv/types/rpc-types'
import {createConcivStateDir} from '@conciv/home/state-dir'
import {
  TRUSTED_BROWSERS_FILE,
  grantBrowser,
  readTrustedBrowsers,
  tokenHash,
  type BrowserGrant,
  type BrowserRequester,
  type GrantedBrowser,
} from '@conciv/home/engine-trust'
import {browserGrantRequester} from '@conciv/protocol/schema/browser-grant'
import {WIDGET_PAGE_PATH} from './api/widget-page.js'
import {os} from './api/rpc/mount.js'
import {corsMiddleware, type CorsVars} from './lib/cors.js'
import type {EngineRuntime} from './lib/logging.js'
import {causeFrom, engineErrors} from '@conciv/errors'
import {Log} from '@internal/log'
import {promiseInUnit} from '@internal/log/server'

export const AUTH_PROCEDURE_PATHS: readonly string[] = [
  '/rpc/auth/trust',
  '/rpc/auth/exchange',
  '/rpc/auth/requestCode',
]

export const OPEN_PATHS: readonly string[] = [
  '/health',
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
  grant: (grant: BrowserGrant) => Promise<GrantedBrowser>
  hold: (socket: EngineSocket, held: {readonly token: string; readonly revoked: () => void}) => () => void
  close: () => void
}

const TRUST_FILE_POLL_MS = 250

type TrustRow = {readonly expiresAt: number | null}

type TrustRows = {
  readonly row: (hash: string) => TrustRow | null
  readonly refresh: () => Promise<boolean>
  readonly add: (granted: GrantedBrowser) => void
}

function makeTrustRows(stateDir: string, runtime: EngineRuntime): TrustRows {
  const state = {rows: new Map<string, number | null>()}
  return {
    row: (hash) => {
      const expiresAt = state.rows.get(hash)
      if (expiresAt === undefined) return null
      if (expiresAt !== null && Date.now() >= expiresAt) return null
      return {expiresAt}
    },
    refresh: async () => {
      try {
        const rows = await readTrustedBrowsers(stateDir)
        state.rows = new Map(rows.map((entry) => [entry.hash, entry.expiresAt]))
        return true
      } catch (error) {
        runtime.logInUnit(
          'login.trust-changed',
          Log.error('[core] the trusted browsers file could not be read; the browsers read before it stay trusted', {
            stateDir,
            cause: error,
          }),
        )
        return false
      }
    },
    add: (granted) => {
      state.rows.set(tokenHash(granted.token), granted.expiresAt)
    },
  }
}

function makeTrustTurns() {
  const state = {settled: Promise.resolve()}
  return <T>(run: () => Promise<T>): Promise<T> => {
    const turn = state.settled.then(run)
    state.settled = turn.then(
      () => undefined,
      () => undefined,
    )
    return turn
  }
}

type HeldBrowser = {readonly hash: string; readonly revoked: () => void}

type HeldSocket = HeldBrowser & {expiry: NodeJS.Timeout | null}

type HeldSockets = {
  readonly hold: (socket: EngineSocket, holding: HeldBrowser & TrustRow) => () => void
  readonly dropUntrusted: (trusts: (hash: string) => boolean) => void
  readonly release: () => void
}

function makeHeldSockets(): HeldSockets {
  const held = new Map<EngineSocket, HeldSocket>()
  const state = {watching: true}
  const forget = (socket: EngineSocket, entry: HeldSocket): void => {
    if (held.get(socket) !== entry) return
    if (entry.expiry !== null) clearTimeout(entry.expiry)
    held.delete(socket)
  }
  const letGo = (socket: EngineSocket, entry: HeldSocket): void => {
    forget(socket, entry)
    entry.revoked()
    socket.close(REVOKED_SOCKET_CLOSE_CODE, 'this browser is no longer trusted')
  }
  return {
    hold: (socket, holding) => {
      if (!state.watching) return () => {}
      const entry: HeldSocket = {hash: holding.hash, revoked: holding.revoked, expiry: null}
      held.set(socket, entry)
      if (holding.expiresAt !== null) {
        entry.expiry = setTimeout(() => letGo(socket, entry), Math.max(holding.expiresAt - Date.now(), 0))
        entry.expiry.unref()
      }
      return () => forget(socket, entry)
    },
    dropUntrusted: (trusts) => {
      for (const [socket, entry] of held) if (!trusts(entry.hash)) letGo(socket, entry)
    },
    release: () => {
      state.watching = false
      for (const entry of held.values()) if (entry.expiry !== null) clearTimeout(entry.expiry)
      held.clear()
    },
  }
}

export async function watchTrustedBrowsers(stateDir: string, runtime: EngineRuntime): Promise<TrustedBrowsers> {
  await createConcivStateDir(stateDir)
  const rows = makeTrustRows(stateDir, runtime)
  const inTurn = makeTrustTurns()
  const sockets = makeHeldSockets()
  const trusts = (hash: string): boolean => rows.row(hash) !== null
  await inTurn(rows.refresh)
  const closeRevoked = (): void => {
    runtime.forkUnit(
      'login.trust-changed',
      promiseInUnit(async () => {
        if (await inTurn(rows.refresh)) sockets.dropUntrusted(trusts)
      }),
    )
  }
  const file = join(stateDir, TRUSTED_BROWSERS_FILE)
  watchFile(file, {interval: TRUST_FILE_POLL_MS, persistent: false}, closeRevoked)
  return {
    has: (token) => trusts(tokenHash(token)),
    grant: (grant) =>
      inTurn(async () => {
        const granted = await grantBrowser(stateDir, grant)
        rows.add(granted)
        return granted
      }),
    hold: (socket, holding) => {
      const hash = tokenHash(holding.token)
      const row = rows.row(hash)
      if (row === null) return () => {}
      return sockets.hold(socket, {hash, revoked: holding.revoked, expiresAt: row.expiresAt})
    },
    close: () => {
      unwatchFile(file, closeRevoked)
      sockets.release()
    },
  }
}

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

function grantRefused(error: unknown) {
  return engineErrors.HOME_UNREACHABLE({
    message: 'the browser could not be written to the trusted browsers file',
    ...causeFrom(error),
  })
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
        const granted = yield* Effect.tryPromise({
          try: () => deps.browsers.grant({...describeRequester(context), grantedAt: deps.now()}),
          catch: grantRefused,
        })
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
        return yield* Effect.tryPromise({
          try: () => deps.browsers.grant({...browserGrantRequester(input), grantedAt: deps.now()}),
          catch: grantRefused,
        })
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
