import {z} from 'zod'
import {EvlogError} from 'evlog'
import {Debouncer} from '@tanstack/pacer'
import {focusManager} from '@tanstack/query-core'
import {causeFrom, clientErrors} from '@conciv/errors'
import {WebSocketLinkTransport} from '@orpc/client/websocket'
import {engineTarget, type RouteFetch} from './plugin-route.js'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {contract, type ExchangeResult, SOCKET_TRUST_FRAME} from '@conciv/protocol'
import {isAsyncIteratorObject, listenAbort, runWithSignal, sleep} from '@orpc/shared'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM, CONCIV_VERSION_HEADER, RPC_WS_PATH} from '@conciv/types/rpc-types'
import {RetryLinkPlugin, type RetryLinkPluginAttemptOptions, type RetryLinkPluginContext} from '@orpc/client/plugins'
import {
  getAsyncIteratorObjectSchemasDetails,
  getRouterContract,
  ProcedureContract,
  type RouterContractClient,
} from '@orpc/contract'
import {
  type ClientLink,
  type ClientOptions,
  ConnectionClosedError,
  createORPCClient,
  wrapAsyncIteratorPreservingEventMeta,
} from '@orpc/client'
import {
  RPCLinkCodec,
  StandardLink,
  type StandardLinkInterceptor,
  type StandardLinkPlugin,
  type StandardLinkTransport,
} from '@orpc/client/standard'
import {
  CONCIV_CLIENT_HEADER,
  CONCIV_HARNESS_SESSION_HEADER,
  CONCIV_ORIGIN_HEADER,
  CONCIV_SESSION_HEADER,
  type HarnessSessionId,
} from '@conciv/types/chat-types'
import {
  callRetryDelayMs,
  type ConnectionEffect,
  type ConnectionSignal,
  type ConnectionState,
  createConnectionState,
  defaultEngineConnectionTimings,
  type EngineConnectionTimings,
  type PageEvent,
  reachability,
  retriable,
  transitionPage,
  type TrustStatus,
  unauthorized,
} from './engine-connection-machine.js'

export type RpcClientContext = RetryLinkPluginContext & {
  concivSessionId?: string
  concivOrigin?: 'hub'
  concivClient?: string
  concivHarnessSessionId?: HarnessSessionId
}

export type SessionAccessor = () => string | null

export type TrustListener = (status: TrustStatus, previous: TrustStatus) => void

export type ReachabilityListener = (reachable: boolean) => void

export type EngineTokenSource = () => Promise<string>

export type PageSource = () => BrowserTab | undefined

export type EngineConnectionSetup = {
  readonly timings?: EngineConnectionTimings
  readonly token?: string
  readonly tokenSource?: EngineTokenSource
  readonly page?: PageSource
}

export type EngineTrust = {
  isTrusted: () => boolean
  status: () => TrustStatus
  subscribe: (listener: TrustListener) => () => void
  requestTrust: (options?: {storedOnly?: boolean}) => Promise<boolean>
  requestTrustWithToken: (token: string) => Promise<boolean>
  requestTrustWithCode: (code: string) => Promise<ExchangeResult>
  requestAuthCode: (options?: {reissue?: boolean}) => Promise<void>
}

export type EngineConnection = {
  readonly link: ClientLink<RpcClientContext>
  readonly dispose: () => void
  readonly fetchRoute?: RouteFetch
  readonly trust: EngineTrust
  readonly reset: () => void
  readonly subscribeReachability: (listener: ReachabilityListener) => () => void
  readonly version: () => Promise<string | null>
}

const MIN_UPTIME = 1000
const NORMAL_CLOSE_CODE = 1000
const ABNORMAL_CLOSE_CODE = 1006
const SOCKET_NOT_OPEN_MESSAGE = 'Cannot send message, WebSocket is not open.'
const CONNECTION_CLOSED_MESSAGE = 'The engine connection closed before the call was answered.'
const SOCKET_RETIRED_MESSAGE = 'The engine socket was retired before the call was answered.'
const EVENT_STREAM_ENDED_MESSAGE = 'The engine ended the event stream.'
const EVENT_STREAM_PATH = 'event.subscribe'
const RETRY_PLUGIN = '~retry'
const TOKEN_STORAGE_PREFIX = 'conciv:engine-token:'
const HEALTH_PATH = '/health'

const EngineHealthSchema = z.object({ok: z.literal(true)})

export type EngineUnreachable = EvlogError

export function engineUnreachable(message: string): EngineUnreachable {
  return clientErrors.ENGINE_UNREACHABLE({message})
}

export function isEngineUnreachable(value: unknown): value is EngineUnreachable {
  return EvlogError.isEvlogError(value) && value.code === clientErrors.ENGINE_UNREACHABLE.code
}

function retireSocket(controller: AbortController | undefined): void {
  controller?.abort(engineUnreachable(SOCKET_RETIRED_MESSAGE))
}

function storageRefused(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'SecurityError' || error.name === 'QuotaExceededError')
}

function tokenStorage(): Storage | undefined {
  return typeof window === 'undefined' ? undefined : (localStorage ?? undefined)
}

export function normalizeApiBase(apiBase: string): string {
  const url = new URL(apiBase === '' ? '/' : apiBase, typeof location === 'undefined' ? undefined : location.href)
  const path = url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname
  return `${url.origin}${path}`
}

export function engineTokenStorageKey(apiBase: string): string {
  return `${TOKEN_STORAGE_PREFIX}${normalizeApiBase(apiBase)}`
}

function pageFocus(focused: boolean): PageEvent {
  return focused ? {type: 'page-visible'} : {type: 'page-hidden'}
}

function rpcSocketUrl(key: string, token: string | undefined): string {
  const url = new URL(`${key}${RPC_WS_PATH}`)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  if (token !== undefined && token !== '') url.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  return url.toString()
}

function isStreamingCall(path: readonly string[]): boolean {
  const procedure = getRouterContract(contract, path)
  return (
    procedure instanceof ProcedureContract &&
    getAsyncIteratorObjectSchemasDetails(procedure['~orpc'].outputSchemas) !== undefined
  )
}

export function callHeaders(options: ClientOptions<RpcClientContext>): Record<string, string> {
  const {concivSessionId, concivOrigin, concivClient, concivHarnessSessionId} = options.context
  return {
    ...(concivSessionId ? {[CONCIV_SESSION_HEADER]: concivSessionId} : {}),
    ...(concivOrigin ? {[CONCIV_ORIGIN_HEADER]: concivOrigin} : {}),
    ...(concivClient ? {[CONCIV_CLIENT_HEADER]: concivClient} : {}),
    ...(concivHarnessSessionId ? {[CONCIV_HARNESS_SESSION_HEADER]: concivHarnessSessionId} : {}),
  }
}

function isTrusted(status: TrustStatus): boolean {
  return status === 'trusted'
}

export function trustedAgain(
  trust: EngineTrust | undefined,
  signal: AbortSignal | undefined,
  ready: (status: TrustStatus) => boolean = isTrusted,
): Promise<void> {
  if ((trust !== undefined && ready(trust.status())) || signal?.aborted === true) return Promise.resolve()
  return new Promise((resolve) => {
    const settle = (): void => {
      stopTrust()
      signal?.removeEventListener('abort', settle)
      resolve()
    }
    const stopTrust =
      trust?.subscribe((status) => {
        if (ready(status)) settle()
      }) ?? (() => {})
    signal?.addEventListener('abort', settle)
  })
}

export function makeEngineConnection(key: string, setup: EngineConnectionSetup): EngineConnection {
  const timings = setup.timings ?? defaultEngineConnectionTimings
  const lifetime = new AbortController()
  function withStorage<A>(io: () => A, fallback: A): A {
    try {
      return io()
    } catch (error) {
      if (!storageRefused(error))
        globalThis.reportError?.(
          clientErrors.FAILED({message: '[conciv] the engine token storage failed', ...causeFrom(error)}),
        )
      return fallback
    }
  }

  function readStoredToken(): string | undefined {
    return withStorage(() => tokenStorage()?.getItem(engineTokenStorageKey(key)) ?? undefined, undefined)
  }

  function storeToken(token: string): void {
    return withStorage(() => tokenStorage()?.setItem(engineTokenStorageKey(key), token), undefined)
  }

  function forgetToken(token: string): void {
    if (readStoredToken() === token)
      withStorage(() => tokenStorage()?.removeItem(engineTokenStorageKey(key)), undefined)
  }

  async function sourcedToken(source: EngineTokenSource, signal: AbortSignal): Promise<string | undefined> {
    try {
      return await runWithSignal(signal, source)
    } catch (error) {
      signal.throwIfAborted()
      globalThis.reportError?.(
        clientErrors.FAILED({message: '[conciv] the host could not provide an engine token', ...causeFrom(error)}),
      )
      return undefined
    }
  }

  const page = {connection: createConnectionState(readStoredToken(), timings), visible: true}
  const current = (): ConnectionState => page.connection
  const listeners = new Set<(signal: ConnectionSignal) => void>()
  const changes = new Set<() => void>()
  const streams = new Set<() => void>()
  let live: WebSocket | undefined
  let transport: WebSocketLinkTransport<RpcClientContext> | undefined
  let opening: AbortController | undefined
  const retryTimer = new Debouncer((attempt: number) => dispatch({type: 'retry-due', attempt}), {wait: 0})
  const uptimeTimer = new Debouncer((attempt: number) => dispatch({type: 'uptime-reached', attempt}), {
    wait: MIN_UPTIME,
  })
  const idleWatch = new Debouncer(() => dispatch({type: 'stalled'}), {wait: timings.idleTimeoutMs})
  let asking: Promise<boolean> | undefined

  const connectToken = async (signal: AbortSignal) =>
    setup.token ?? (setup.tokenSource && sourcedToken(setup.tokenSource, signal))

  const listen = (handle: (signal: ConnectionSignal) => void, initial?: ConnectionSignal) => {
    const listener = (signal: ConnectionSignal) => {
      try {
        handle(signal)
      } catch (error) {
        globalThis.reportError?.(
          clientErrors.FAILED({message: '[conciv] a connection listener failed', ...causeFrom(error)}),
        )
      }
    }
    if (!lifetime.signal.aborted) listeners.add(listener)
    if (initial) listener(initial)
    return () => listeners.delete(listener)
  }

  const dispatch = (event: PageEvent): void => {
    const before = current()
    const next = transitionPage(page, event)
    Object.assign(page, next.state)
    for (const effect of next.effects) perform(effect)
    if (before !== current()) for (const changed of changes) changed()
  }

  const settled = (ready: (state: ConnectionState) => boolean, signal = lifetime.signal): Promise<void> => {
    if (ready(current()) || signal.aborted) return Promise.resolve()
    return new Promise((resolve) => {
      const finish = () => {
        changes.delete(changed)
        signal.removeEventListener('abort', finish)
        resolve()
      }
      const changed = () => {
        if (ready(current())) finish()
      }
      changes.add(changed)
      signal.addEventListener('abort', finish)
    })
  }

  const watchedWhileOpen = async (call: () => Promise<unknown>, signal: AbortSignal): Promise<unknown> => {
    signal.throwIfAborted()
    const release = () => {
      signal.removeEventListener('abort', release)
      streams.delete(release)
      if (streams.size === 0) idleWatch.cancel()
    }
    streams.add(release)
    if (streams.size === 1) idleWatch.maybeExecute()
    signal.addEventListener('abort', release)
    try {
      const output = await call()
      if (isAsyncIteratorObject(output)) return wrapAsyncIteratorPreservingEventMeta(output, {onFinish: release})
      release()
      return output
    } catch (error) {
      release()
      throw error
    }
  }

  const connectAttempt = async (): Promise<WebSocket> => {
    await settled((state) => state.socket === 'connecting')
    lifetime.signal.throwIfAborted()
    const {attempt} = current()
    const controller = opening
    if (!controller) throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
    const {signal} = controller
    listenAbort(signal, () => {
      transport = undefined
    })
    const closed = (code: number) => {
      retireSocket(controller)
      dispatch({type: 'socket-closed', attempt, code})
    }
    try {
      signal.throwIfAborted()
      const token = await connectToken(signal)
      signal.throwIfAborted()
      const socket = new WebSocket(rpcSocketUrl(key, token))
      live = socket
      const timeout = new Debouncer(() => closed(ABNORMAL_CLOSE_CODE), {wait: timings.openTimeoutMs})
      timeout.maybeExecute()
      listenAbort(signal, () => {
        timeout.cancel()
        uptimeTimer.cancel()
        live = undefined
        socket.close(NORMAL_CLOSE_CODE)
      })
      socket.addEventListener(
        'open',
        () => {
          timeout.cancel()
          if (streams.size > 0) idleWatch.maybeExecute()
          dispatch({type: 'socket-opened', attempt})
        },
        {signal, once: true},
      )
      socket.addEventListener(
        'message',
        () => {
          if (streams.size > 0) idleWatch.maybeExecute()
        },
        {signal},
      )
      socket.addEventListener('close', (event) => closed(event.code), {signal})
      socket.addEventListener('error', () => closed(ABNORMAL_CLOSE_CODE), {signal})
      return socket
    } catch (error) {
      if (!signal.aborted) closed(ABNORMAL_CLOSE_CODE)
      throw error
    }
  }

  const checkHealth = async (attempt: number, probe: AbortController) => {
    const timeout = new Debouncer(() => retireSocket(probe), {wait: timings.openTimeoutMs})
    timeout.maybeExecute()
    const stop = listenAbort(probe.signal, timeout.cancel)
    try {
      const response = await fetch(`${key}${HEALTH_PATH}`, {signal: probe.signal})
      const answered = EngineHealthSchema.safeParse(await response.json()).success
      dispatch({type: answered ? 'health-answered' : 'health-unanswered', attempt})
    } catch {
      dispatch({type: 'health-unanswered', attempt})
    } finally {
      stop()
      timeout.cancel()
    }
  }

  const sendTrustFrame = (token: string | undefined) => {
    let tab: BrowserTab | undefined
    try {
      tab = setup.page?.()
    } catch (error) {
      globalThis.reportError?.(
        clientErrors.FAILED({message: '[conciv] the page could not be read for the trust frame', ...causeFrom(error)}),
      )
    }
    try {
      live?.send(JSON.stringify({type: SOCKET_TRUST_FRAME, token, page: tab}))
    } catch (error) {
      globalThis.reportError?.(
        clientErrors.FAILED({message: '[conciv] the trust frame could not be sent', ...causeFrom(error)}),
      )
    }
  }

  const performAttempt = (effect: Extract<ConnectionEffect, {attempt: number}>): void => {
    switch (effect.type) {
      case 'schedule-retry':
        retryTimer.setOptions({wait: effect.delayMs})
        retryTimer.maybeExecute(effect.attempt)
        return
      case 'check-health':
      case 'open-socket':
        retireSocket(opening)
        opening = new AbortController()
        transport ??= new WebSocketLinkTransport({
          connect: connectAttempt,
          connectOnInit: true,
          reconnect: false,
        })
        if (effect.type === 'check-health') void checkHealth(effect.attempt, opening)
        return
      case 'schedule-uptime':
        uptimeTimer.maybeExecute(effect.attempt)
        return
    }
    return effect satisfies never
  }

  const perform = (effect: ConnectionEffect): void => {
    if ('attempt' in effect) return performAttempt(effect)
    switch (effect.type) {
      case 'close-socket':
        retireSocket(opening)
        return
      case 'send-trust-frame':
        return sendTrustFrame(effect.token)
      case 'publish':
        return listeners.forEach((listener) => listener(effect.signal))
      case 'ask-trust':
      case 'check-stored-token':
        void requestTrust(effect.type === 'check-stored-token')
        return
      case 'store-token':
        return storeToken(effect.token)
      case 'forget-token':
        return forgetToken(effect.token)
    }
    return effect satisfies never
  }

  const refused = <E>(error: E, credential: string | undefined) => {
    if (error instanceof ConnectionClosedError)
      return clientErrors.ENGINE_UNREACHABLE({message: CONNECTION_CLOSED_MESSAGE, ...causeFrom(error)})
    if (unauthorized(error)) dispatch({type: 'unauthorized', token: credential})
    return error
  }

  const streamRetriable = (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): boolean => {
    if (!unauthorized(options.error)) return retriable(options)
    refused(options.error, current().token)
    return options.signal?.aborted !== true
  }

  const retryDelay = async (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): Promise<number> => {
    if (unauthorized(options.error)) await trustedAgain(trust, options.signal)
    if (isStreamingCall(options.path)) await settled((state) => state.socket === 'open', options.signal)
    else await sleep(callRetryDelayMs(options, timings), {signal: options.signal})
    return 0
  }

  async function* endedAsDrop(output: AsyncIteratorObject<unknown, unknown, void>, signal: AbortSignal | undefined) {
    yield* output
    if (signal?.aborted === true) return
    dispatch({type: 'stream-ended'})
    throw engineUnreachable(EVENT_STREAM_ENDED_MESSAGE)
  }

  const endedInterceptor: StandardLinkInterceptor<RpcClientContext> = async (call) => {
    const output = await call.next()
    if (call.path.join('.') !== EVENT_STREAM_PATH || !isAsyncIteratorObject(output)) return output
    return endedAsDrop(output, call.signal)
  }

  const eventStreamEnd: StandardLinkPlugin<RpcClientContext> = {
    name: 'conciv-event-stream-end',
    before: [RETRY_PLUGIN],
    init: (options) => ({...options, interceptors: [...(options.interceptors ?? []), endedInterceptor]}),
  }

  const unauthorizedInterceptor: StandardLinkInterceptor<RpcClientContext> = async (options) => {
    const sent = current().token
    const output = await options.next().catch((error: unknown) => {
      throw refused(error, sent)
    })
    if (!isAsyncIteratorObject(output)) return output
    return wrapAsyncIteratorPreservingEventMeta(output, {mapError: (error) => refused(error, current().token)})
  }

  const unauthorizedMapping: StandardLinkPlugin<RpcClientContext> = {
    name: 'conciv-unauthorized',
    after: [RETRY_PLUGIN],
    init: (options) => ({...options, interceptors: [unauthorizedInterceptor, ...(options.interceptors ?? [])]}),
  }

  const socketTransport: StandardLinkTransport<RpcClientContext> = {
    send: async (request, path, options) => {
      dispatch({type: 'socket-needed'})
      const start = current()
      await settled(
        (state) => state.socket === 'open' || state.socket === 'closed' || state.attempt !== start.attempt,
        request.signal,
      )
      request.signal?.throwIfAborted()
      const bound = opening
      if (current().socket !== 'open' || !transport || !bound) throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
      const signal = request.signal ? AbortSignal.any([bound.signal, request.signal]) : bound.signal
      return transport.send({...request, signal}, path, options)
    },
  }

  const announcedRetry = (onRetry: RpcClientContext['onRetry']): Pick<RpcClientContext, 'retryDelay' | 'onRetry'> => {
    const announced: {retryOutcome: ReturnType<NonNullable<RpcClientContext['onRetry']>>} = {retryOutcome: undefined}
    return {
      retryDelay: (attempt) => {
        announced.retryOutcome = onRetry?.(attempt)
        return retryDelay(attempt)
      },
      onRetry: () => {
        const {retryOutcome} = announced
        announced.retryOutcome = undefined
        return retryOutcome
      },
    }
  }

  const rpc = new StandardLink<RpcClientContext>(new RPCLinkCodec({headers: callHeaders}), socketTransport, {
    plugins: [
      new RetryLinkPlugin<RpcClientContext>({
        default: {retry: Number.POSITIVE_INFINITY, retryDelay, shouldRetry: retriable},
      }),
      eventStreamEnd,
      unauthorizedMapping,
    ],
  })

  const link: ClientLink<RpcClientContext> = {
    call: (path, input, options) => {
      const signal = options.signal ? AbortSignal.any([lifetime.signal, options.signal]) : lifetime.signal
      dispatch({type: 'socket-needed'})
      if (isStreamingCall(path))
        return watchedWhileOpen(
          () =>
            rpc.call(path, input, {
              ...options,
              signal,
              context: {shouldRetry: streamRetriable, ...options.context, ...announcedRetry(options.context.onRetry)},
            }),
          signal,
        )
      const deadline = Date.now() + timings.callDeadlineMs
      const asked = options.context.shouldRetry
      const callerRetries = async (
        attempt: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>,
      ): Promise<boolean> => {
        if (asked === undefined) return Date.now() < deadline && retriable(attempt)
        return typeof asked === 'function' ? asked(attempt) : asked
      }
      const shouldRetry = async (attempt: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): Promise<boolean> => {
        if (signal.aborted || !(await callerRetries(attempt))) return false
        refused(attempt.error, current().token)
        return true
      }
      return rpc.call(path, input, {...options, signal, context: {...options.context, shouldRetry}})
    },
  }

  const auth = createORPCClient<RouterContractClient<typeof contract, RpcClientContext>>(link).auth

  const answered = async <A>(call: (signal: AbortSignal) => Promise<A>): Promise<A> => {
    const controller = new AbortController()
    const timeout = new Debouncer(
      () => controller.abort(new DOMException('The trust request timed out', 'TimeoutError')),
      {wait: timings.authTimeoutMs},
    )
    timeout.maybeExecute()
    const stop = listenAbort(lifetime.signal, timeout.cancel)
    try {
      return await call(controller.signal)
    } finally {
      stop()
      timeout.cancel()
    }
  }

  const trustAnswer = async (token: string | undefined): Promise<boolean> => {
    dispatch({type: 'socket-needed'})
    await settled((state) => state.socket === 'open' || (state.socket === 'waiting' && state.retries > 0))
    lifetime.signal.throwIfAborted()
    if (current().socket !== 'open') throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
    try {
      const answer = await answered((signal) => auth.trust({token}, {signal, context: {retry: 0}}))
      return answer.trusted
    } catch (error) {
      if (unauthorized(error)) return false
      throw error
    }
  }

  const settle = (token: string | undefined, trusted: boolean): boolean => {
    dispatch({type: trusted ? 'trusted' : 'trust-refused', token})
    return trusted
  }

  const askWithToken = async (token: string | undefined) => settle(token, await trustAnswer(token))

  const askWithSource = async (held: string | undefined, source: EngineTokenSource, storedOnly: boolean) => {
    if (await trustAnswer(held)) return settle(held, true)
    if (storedOnly) return false
    const sourced = await sourcedToken(source, lifetime.signal)
    if (sourced === undefined) return settle(held, false)
    if (await trustAnswer(sourced)) return settle(sourced, true)
    settle(held, false)
    return settle(sourced, false)
  }

  const ask = async (storedOnly: boolean): Promise<boolean> => {
    try {
      const held = current().token ?? readStoredToken()
      if (!setup.tokenSource) return await askWithToken(held)
      return await askWithSource(held, setup.tokenSource, storedOnly)
    } catch (error) {
      if (!lifetime.signal.aborted) {
        globalThis.reportError?.(
          clientErrors.FAILED({
            message: '[conciv] the dev server could not be reached for the trust check',
            ...causeFrom(error),
          }),
        )
        dispatch({type: 'trust-unanswered'})
      }
      return false
    }
  }

  const pending = (asked: Promise<boolean>) => {
    const answer = asked.finally(() => {
      if (asking === answer) asking = undefined
    })
    asking = answer
    return answer
  }

  const requestTrust = async (storedOnly: boolean) => {
    if (current().trust === 'trusted') return true
    return (asking ?? pending(ask(storedOnly))).catch(() => false)
  }

  const trust: EngineTrust = {
    isTrusted: () => current().trust === 'trusted',
    status: () => current().trust,
    subscribe: (listener) =>
      listen((signal) => {
        if (signal.type === 'status') listener(signal.status, signal.previous)
      }),
    requestTrust: (options = {}) => requestTrust(options.storedOnly ?? false),
    requestTrustWithToken: (token) => pending(askWithToken(token)),
    requestTrustWithCode: async (code) => {
      const result = await answered((signal) => auth.exchange({code}, {signal}))
      if (result.type === 'trusted') dispatch(result)
      return result
    },
    requestAuthCode: async (options = {}) => {
      await answered((signal) => auth.requestCode({reissue: options.reissue ?? false}, {signal}))
    },
  }

  if (typeof window !== 'undefined')
    window.addEventListener(
      'storage',
      (event) => {
        if (event.key === engineTokenStorageKey(key) && event.newValue !== null) dispatch({type: 'token-stored'})
      },
      {signal: lifetime.signal},
    )

  dispatch(pageFocus(focusManager.isFocused()))
  const unsubscribe = focusManager.subscribe((focused) => dispatch(pageFocus(focused)))
  if (setup.page !== undefined) dispatch({type: 'socket-needed'})

  const dispose = (): void => {
    if (lifetime.signal.aborted) return
    unsubscribe()
    retryTimer.cancel()
    uptimeTimer.cancel()
    idleWatch.cancel()
    lifetime.abort(engineUnreachable(CONNECTION_CLOSED_MESSAGE))
    dispatch({type: 'disposed'})
    transport = undefined
    opening = undefined
    listeners.clear()
  }

  return {
    link,
    dispose,
    fetchRoute: async (path, init) => {
      const signal = init.signal ? AbortSignal.any([lifetime.signal, init.signal]) : lifetime.signal
      const token = current().token ?? (await connectToken(signal))
      return fetch(engineTarget(key, path, token), {...init, signal})
    },
    trust,
    reset: () => dispatch({type: 'reset-requested'}),
    subscribeReachability: (listener) => {
      const reachable = reachability(current())
      return listen(
        (signal) => {
          if (signal.type === 'reachable') listener(signal.reachable)
        },
        reachable === undefined ? undefined : {type: 'reachable', reachable},
      )
    },
    version: async () =>
      (await fetch(`${key}${HEALTH_PATH}`, {signal: lifetime.signal})).headers.get(CONCIV_VERSION_HEADER),
  }
}
