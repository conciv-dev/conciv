import {call as callProcedure, ORPCError, Procedure, type AnyProcedure, type AnyRouter} from '@orpc/server'
import {createORPCClient, type ClientLink, type ClientOptions} from '@orpc/client'
import {getAsyncIteratorObjectSchemasDetails, reconcileORPCError} from '@orpc/contract'
import {
  createConnectionState,
  engineUnreachable,
  REVOKED_SOCKET_CLOSE_CODE,
  transitionConnection,
  type ConnectionEvent,
  type ConnectionState,
} from '@conciv/client'
import type {
  BrowserEngineConnection,
  EngineTrust,
  ReachabilityListener,
  RpcClientContext,
  TrustListener,
} from '@conciv/client'
import type {EngineClient} from '@conciv/client'
import type {ExchangeResult} from '@conciv/protocol'
import type {BrowserTabHolder} from '@conciv/types/chat-types'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {Cause} from 'effect'
import {lookup} from './fake-router.js'
import {aborted} from './fake-channel.js'
import type {FakeConnectOptions, FakePages} from './fake-types.js'

const SOCKET_NOT_OPEN_MESSAGE = 'Cannot send message, WebSocket is not open.'
const CONNECTION_CLOSED_MESSAGE = 'The engine connection closed before the call was answered.'

function makeLoginCode(): string {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] ?? 0)
    .padStart(6, '0')
    .slice(-6)
}

const MAX_CODE_FAILURES = 5

function issueCode(access: Access): string {
  const code = makeLoginCode()
  access.code = code
  access.failures = 0
  return code
}

function unauthorizedCall(): never {
  throw new ORPCError('UNAUTHORIZED', {message: 'this browser is not authorized'})
}

function refusedTrust(error: unknown): boolean {
  return error instanceof ORPCError && error.code === 'UNAUTHORIZED'
}

export type Access = {
  readonly pages: FakePages
  required: string | undefined
  code: string | undefined
  failures: number
  readonly links: Set<AbortController>
  readonly connections: Set<FakeConnection>
  readonly unanswered: string[]
  up: PromiseWithResolvers<void> | undefined
}

type FakeConnection = {
  readonly connection: BrowserEngineConnection
  readonly revoke: () => void
  readonly reachable: (reachable: boolean) => void
}

function accepts(access: Access, token: string | undefined): boolean {
  return access.required === undefined || token === access.required
}

async function reachEngine(access: Access, procedure: AnyProcedure, path: readonly string[]): Promise<void> {
  const dropped = access.up
  if (dropped === undefined) return
  const held =
    path[0] === 'auth' || getAsyncIteratorObjectSchemasDetails(procedure['~orpc'].outputSchemas) !== undefined
  if (!held) throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
  await dropped.promise
}

export function fakeConnection(
  router: AnyRouter,
  access: Access,
  version: () => string | null,
  options: FakeConnectOptions,
): FakeConnection {
  const state: {current: ConnectionState} = {current: {...createConnectionState(options.token), socket: 'open'}}
  const shown: {holder: BrowserTabHolder | null; hide: (() => void) | null; gone: boolean} = {
    holder: null,
    hide: null,
    gone: false,
  }
  const read = (): BrowserTab | undefined => {
    try {
      return options.page?.()
    } catch {
      return undefined
    }
  }
  const hidePage = (): void => {
    const stop = shown.hide
    shown.holder = null
    shown.hide = null
    stop?.()
  }
  const reconcilePage = (): void => {
    const tab = read()
    if (shown.gone || tab === undefined || access.up !== undefined || !accepts(access, state.current.token)) {
      hidePage()
      return
    }
    if (shown.hide !== null) return
    const opened = access.pages.show(tab)
    shown.holder = opened.holder
    shown.hide = opened.release
  }
  const trustListeners = new Set<TrustListener>()
  const reachabilityListeners = new Set<ReachabilityListener>()
  const dispatch = (event: ConnectionEvent): void => {
    const next = transitionConnection(state.current, event)
    state.current = {...next.state, socket: 'open'}
    reconcilePage()
    for (const effect of next.effects) {
      if (effect.type !== 'publish') continue
      const signal = effect.signal
      if (signal.type === 'status') trustListeners.forEach((listener) => listener(signal.status, signal.previous))
      else reachabilityListeners.forEach((listener) => listener(signal.reachable))
    }
  }
  const invoke = async (path: readonly string[], input: unknown, signal: AbortSignal | undefined): Promise<unknown> => {
    const procedure = lookup(router, path)
    if (!(procedure instanceof Procedure))
      throw new ORPCError('NOT_FOUND', {message: `no procedure at ${path.join('.')}`})
    await reachEngine(access, procedure, path)
    const sent = state.current.token
    if (path[0] !== 'auth' && !accepts(access, sent)) {
      access.unanswered.push(`${path.join('.')} before the browser was trusted`)
      dispatch({type: 'unauthorized', token: sent})
      unauthorizedCall()
    }
    const lifetime = new AbortController()
    access.links.add(lifetime)
    const release = (): void => {
      access.links.delete(lifetime)
      lifetime.abort()
    }
    const ended = signal === undefined ? lifetime.signal : AbortSignal.any([signal, lifetime.signal])
    ended.addEventListener('abort', release, {once: true})
    try {
      const result: unknown = await callProcedure(procedure, input, {
        signal: ended,
        context: {holder: shown.holder},
      })
      if (!isAsyncIterable(result)) {
        release()
        return result
      }
      return heldOpen(result, path, release, {
        link: lifetime.signal,
        caller: signal,
        back: () => backAndTrusted(signal),
        reopen: () => invoke(path, input, signal),
      })
    } catch (error) {
      release()
      if (refusedTrust(error)) dispatch({type: 'unauthorized', token: sent})
      throw error instanceof ORPCError ? await reconcileORPCError(procedure['~orpc'].errorMap, error) : error
    }
  }
  const backAndTrusted = async (caller: AbortSignal | undefined): Promise<void> => {
    await Promise.race([access.up?.promise, ...(caller === undefined ? [] : [aborted(caller)])])
    await new Promise<void>((resolve) => {
      if (state.current.trust === 'trusted' || caller?.aborted === true) {
        resolve()
        return
      }
      const stopTrust = trust.subscribe((status) => {
        if (status !== 'trusted') return
        stopTrust()
        caller?.removeEventListener('abort', resolveOnAbort)
        resolve()
      })
      const resolveOnAbort = (): void => {
        stopTrust()
        resolve()
      }
      caller?.addEventListener('abort', resolveOnAbort, {once: true})
    })
  }
  const retried = async (
    path: readonly string[],
    input: unknown,
    callOptions: ClientOptions<RpcClientContext>,
    attempt: number,
  ): Promise<unknown> =>
    invoke(path, input, callOptions.signal).catch(async (error: unknown) => {
      const asked = callOptions.context.shouldRetry
      const again =
        typeof asked === 'function'
          ? await asked({...callOptions, path: [...path], input, attempt, error, lastEventRetry: undefined})
          : asked === true
      if (!again) throw error
      await new Promise((next) => setTimeout(next))
      return retried(path, input, callOptions, attempt + 1)
    })
  const link: ClientLink<RpcClientContext> = {
    call: (path, input, callOptions) => retried(path, input, callOptions, 1),
  }
  const auth = createORPCClient<EngineClient>(link).auth
  const trustWithToken = async (token: string | undefined): Promise<boolean> => {
    const {trusted} = await auth.trust({token})
    dispatch(trusted ? {type: 'trusted', token} : {type: 'trust-refused', token})
    return trusted
  }
  const sourced = async (): Promise<string | undefined> =>
    options.tokenSource === undefined ? undefined : options.tokenSource().catch(() => undefined)
  const requestTrust = async (storedOnly: boolean): Promise<boolean> => {
    if (state.current.trust === 'trusted') return true
    const held = state.current.token
    if (options.tokenSource === undefined) return trustWithToken(held)
    const {trusted} = await auth.trust({token: held})
    if (trusted) return trustWithToken(held)
    if (storedOnly) return false
    const token = await sourced()
    if (token === undefined) return trustWithToken(held)
    return trustWithToken(token)
  }
  const failWhileDropped = (): void => {
    if (access.up !== undefined) throw new Cause.TimeoutError()
  }
  const trust: EngineTrust = {
    isTrusted: () => state.current.trust === 'trusted',
    status: () => state.current.trust,
    subscribe: (listener) => {
      trustListeners.add(listener)
      return () => trustListeners.delete(listener)
    },
    requestTrust: (requested = {}) => requestTrust(requested.storedOnly ?? false),
    requestTrustWithToken: trustWithToken,
    requestTrustWithCode: async (code) => {
      failWhileDropped()
      const result = await auth.exchange({code})
      if (result.type === 'trusted') dispatch(result)
      return result
    },
    requestAuthCode: async (requested = {}) => {
      failWhileDropped()
      await auth.requestCode({reissue: requested.reissue ?? false})
    },
  }
  reconcilePage()
  return {
    connection: {
      link,
      trust,
      reset: () => undefined,
      dispose: () => {
        shown.gone = true
        hidePage()
      },
      subscribeReachability: (listener) => {
        reachabilityListeners.add(listener)
        listener(access.up === undefined)
        return () => reachabilityListeners.delete(listener)
      },
      version: async () => version(),
    },
    revoke: () => {
      dispatch({type: 'socket-closed', attempt: state.current.attempt, code: REVOKED_SOCKET_CLOSE_CODE})
      hidePage()
    },
    reachable: (reachable) => {
      reconcilePage()
      reachabilityListeners.forEach((listener) => listener(reachable))
    },
  }
}

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value
}

function heldOpen(
  stream: AsyncIterable<unknown>,
  path: readonly string[],
  release: () => void,
  dropped: DroppedStream,
): AsyncGenerator<unknown> {
  return releasedAtEnd(path[0] === 'chat' ? stream : reopenedAfterDrop(stream, dropped), release)
}

async function* releasedAtEnd(stream: AsyncIterable<unknown>, release: () => void): AsyncGenerator<unknown> {
  try {
    yield* stream
  } finally {
    release()
  }
}

type DroppedStream = {
  readonly link: AbortSignal
  readonly caller: AbortSignal | undefined
  readonly back: () => Promise<void>
  readonly reopen: () => Promise<unknown>
}

async function* reopenedAfterDrop(stream: AsyncIterable<unknown>, dropped: DroppedStream): AsyncGenerator<unknown> {
  const droppedByLink = (): boolean => dropped.link.aborted && dropped.caller?.aborted !== true
  try {
    yield* stream
  } catch (error) {
    if (!droppedByLink()) throw error
  }
  if (!droppedByLink()) return
  await dropped.back()
  if (dropped.caller?.aborted === true) return
  const reopened = await dropped.reopen()
  if (isAsyncIterable(reopened)) yield* reopened
}

export function endLinks(access: Access): void {
  const links = [...access.links]
  access.links.clear()
  links.forEach((lifetime) => lifetime.abort(engineUnreachable(CONNECTION_CLOSED_MESSAGE)))
}

export function authHandlers(access: Access) {
  const issuedToken = (): string => {
    access.required ??= crypto.randomUUID()
    return access.required
  }
  return {
    trust: ({token}: {token?: string | undefined}) => ({trusted: accepts(access, token)}),
    requestCode: ({reissue}: {reissue?: boolean | undefined}) => {
      if (reissue === true || access.code === undefined) issueCode(access)
      return {expiresAt: Date.now() + 60_000}
    },
    exchange: ({code}: {code: string}): ExchangeResult => {
      if (access.code === undefined) {
        issueCode(access)
        return {type: 'refused', reason: 'expired'}
      }
      if (code === access.code) {
        access.code = undefined
        return {type: 'trusted', token: issuedToken()}
      }
      access.failures += 1
      if (access.failures < MAX_CODE_FAILURES) return {type: 'refused', reason: 'mismatch'}
      issueCode(access)
      return {type: 'refused', reason: 'expired'}
    },
  }
}
