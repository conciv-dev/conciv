import {
  createORPCClient,
  ORPCError,
  wrapAsyncIteratorPreservingEventMeta,
  type ClientLink,
  type ClientOptions,
} from '@orpc/client'
import {
  RPCLinkCodec,
  StandardLink,
  type StandardLinkInterceptor,
  type StandardLinkPlugin,
  type StandardLinkTransport,
} from '@orpc/client/standard'
import {RetryLinkPlugin, type RetryLinkPluginAttemptOptions, type RetryLinkPluginContext} from '@orpc/client/plugins'
import {
  getAsyncIteratorObjectSchemasDetails,
  getRouterContract,
  ProcedureContract,
  type RouterContractClient,
} from '@orpc/contract'
import {
  ClientPeer,
  decodePeerMessage,
  encodePeerMessage,
  isServerPeerSendMessage,
  type ClientPeerSendMessage,
} from '@standard-server/peer'
import {focusManager} from '@tanstack/query-core'
import {CONCIV_SESSION_HEADER} from '@conciv/types/chat-types'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM, CONCIV_VERSION_HEADER, RPC_WS_PATH} from '@conciv/types/rpc-types'
import {contract, contractCode, SOCKET_TRUST_FRAME, type ExchangeResult, type SocketPage} from '@conciv/protocol'
import {EvlogError, type Log} from 'evlog'
import {z} from 'zod'
import {
  createConnectionState,
  defaultEngineConnectionTimings,
  transitionPage,
  type ConnectionEffect,
  type ConnectionSignal,
  type ConnectionState,
  type EngineConnectionTimings,
  type PageEvent,
  type TrustStatus,
} from './engine-connection-machine.js'
import {clientErrors, engineErrors} from '@conciv/errors'

export type RpcClientContext = RetryLinkPluginContext & {concivSessionId?: string}

export type SessionAccessor = () => string | null

export type TrustListener = (status: TrustStatus, previous: TrustStatus) => void

export type ReachabilityListener = (reachable: boolean) => void

export type EngineTokenSource = () => Promise<string>

export type PageSource = () => SocketPage | undefined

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
  readonly trust: EngineTrust
  readonly reset: () => void
  readonly subscribeReachability: (listener: ReachabilityListener) => () => void
  readonly version: () => Promise<string | null>
}

const MIN_UPTIME_MS = 1000
const NORMAL_CLOSE_CODE = 1000
const ABNORMAL_CLOSE_CODE = 1006
const WEBSOCKET_OPEN = 1
const SOCKET_NOT_OPEN_MESSAGE = 'Cannot send message, WebSocket is not open.'
const CONNECTION_CLOSED_MESSAGE = 'The engine connection closed before the call was answered.'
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

function storageRefused(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'SecurityError' || error.name === 'QuotaExceededError')
}

function tokenStorage(): Storage | undefined {
  return typeof window === 'undefined' ? undefined : (localStorage ?? undefined)
}

function guardedStorage<A>(io: () => A, fallback: A, log: Log): A {
  try {
    return io()
  } catch (error) {
    if (!storageRefused(error)) log.error({message: '[conciv] the engine token storage failed', cause: error})
    return fallback
  }
}

function tokenStorageKey(key: string): string {
  return `${TOKEN_STORAGE_PREFIX}${key}`
}

function readStoredToken(key: string, log: Log): string | undefined {
  return guardedStorage(() => tokenStorage()?.getItem(tokenStorageKey(key)) ?? undefined, undefined, log)
}

function storeToken(key: string, token: string, log: Log): void {
  guardedStorage(() => tokenStorage()?.setItem(tokenStorageKey(key), token), undefined, log)
}

function forgetToken(key: string, token: string, log: Log): void {
  if (readStoredToken(key, log) !== token) return
  guardedStorage(() => tokenStorage()?.removeItem(tokenStorageKey(key)), undefined, log)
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

function peerFrame(raw: unknown): string | Uint8Array<ArrayBuffer> {
  if (typeof raw === 'string') return raw
  return new Uint8Array(raw instanceof ArrayBuffer ? raw : new ArrayBuffer(0))
}

function sessionHeaders(options: ClientOptions<RpcClientContext>): Record<string, string> {
  const id = options.context.concivSessionId
  return id ? {[CONCIV_SESSION_HEADER]: id} : {}
}

function isEventIterator(value: unknown): value is AsyncIteratorObject<unknown, unknown, void> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value
}

function unauthorized(error: unknown): boolean {
  return error instanceof ORPCError && error.code === contractCode(engineErrors.UNAUTHORIZED)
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

async function* heldWhileOpen<A>(output: AsyncIterable<A>, release: () => void): AsyncGenerator<A> {
  try {
    yield* output
  } finally {
    release()
  }
}

function dropped(): void {}

export const consoleLog: Log = {
  trace: dropped,
  debug: dropped,
  info: (...line: unknown[]) => console.info(...line),
  warn: (...line: unknown[]) => console.warn(...line),
  error: (...line: unknown[]) => console.error(...line),
  fatal: (...line: unknown[]) => console.error(...line),
}

async function sourcedToken(source: EngineTokenSource, log: Log): Promise<string | undefined> {
  try {
    return await source()
  } catch (error) {
    log.error({message: '[conciv] the host could not provide an engine token', cause: error})
    return undefined
  }
}

export function makeEngineConnection(
  key: string,
  timings: EngineConnectionTimings = defaultEngineConnectionTimings,
  engineToken?: string,
  engineTokenSource?: EngineTokenSource,
  page?: PageSource,
  log: Log = consoleLog,
): EngineConnection & {readonly dispose: () => void} {
  let state = createConnectionState(readStoredToken(key, log), timings)
  let visible = true
  let dispatching = false
  const queued: PageEvent[] = []
  const stateListeners = new Set<(next: ConnectionState) => void>()
  const signalListeners = new Set<(signal: ConnectionSignal) => void>()
  let live: WebSocket | undefined
  let endAttempt = (): void => {}
  let healthCheck: AbortController | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let uptimeTimer: ReturnType<typeof setTimeout> | undefined
  let idleTimer: ReturnType<typeof setTimeout> | undefined
  let watching = 0
  let asking: Promise<boolean> | undefined
  let delivering = Promise.resolve()

  const current = (): ConnectionState => state
  const disposed = (): boolean => state.socket === 'disposed'

  const safely = <A>(listener: (value: A) => void, value: A): void => {
    try {
      listener(value)
    } catch (error) {
      log.error({message: '[conciv] a connection listener failed', cause: error})
    }
  }

  const transition = (event: PageEvent): void => {
    const before = state
    const next = transitionPage({connection: before, visible}, event)
    visible = next.state.visible
    if (next.state.connection !== before) {
      state = next.state.connection
      for (const listener of stateListeners) listener(state)
    }
    for (const effect of next.effects) perform(effect)
  }

  const dispatch = (event: PageEvent): void => {
    queued.push(event)
    if (dispatching) return
    dispatching = true
    try {
      for (let next = queued.shift(); next !== undefined; next = queued.shift()) transition(next)
    } finally {
      dispatching = false
    }
  }

  const until = (
    holds: (next: ConnectionState) => boolean,
    signal?: AbortSignal,
  ): Promise<ConnectionState | undefined> =>
    new Promise((resolve) => {
      if (holds(state)) return resolve(state)
      if (signal?.aborted === true) return resolve(undefined)
      const stop = (reached: ConnectionState | undefined): void => {
        stateListeners.delete(check)
        signal?.removeEventListener('abort', aborted)
        resolve(reached)
      }
      const check = (next: ConnectionState): void => {
        if (holds(next)) stop(next)
      }
      const aborted = (): void => stop(undefined)
      stateListeners.add(check)
      signal?.addEventListener('abort', aborted, {once: true})
    })

  const writeIfOpen = (data: string | Uint8Array<ArrayBuffer>): boolean => {
    if (current().socket !== 'open' || live?.readyState !== WEBSOCKET_OPEN) return false
    live.send(data)
    return true
  }

  const settled = async (signal: AbortSignal | undefined): Promise<void> => {
    dispatch({type: 'call-started'})
    const start = current()
    if (start.socket === 'open' || start.socket === 'disposed') return
    await until(
      (next) =>
        next.socket === 'open' ||
        next.socket === 'closed' ||
        next.socket === 'disposed' ||
        next.attempt !== start.attempt,
      signal,
    )
  }

  const reopened = (signal: AbortSignal | undefined) =>
    until((next) => next.socket === 'open' || next.socket === 'disposed', signal)

  const sendFrame = async (message: ClientPeerSendMessage): Promise<void> => {
    const encoded = await encodePeerMessage(message)
    const cancelling = message.kind === 'cancel'
    if (!cancelling) await settled(undefined)
    const written = writeIfOpen(encoded)
    if (!written && !cancelling) throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
  }

  const peer = new ClientPeer(sendFrame)

  const closePeer = (reason: unknown): Promise<void> =>
    peer.close(reason).catch((error: unknown) => {
      log.error({message: '[conciv] the rpc peer did not close cleanly', cause: error})
    })

  const watchIdle = (): void => {
    clearTimeout(idleTimer)
    if (watching === 0) return
    idleTimer = setTimeout(() => {
      dispatch({type: 'stalled'})
      watchIdle()
    }, timings.idleTimeoutMs)
  }

  const watchedWhileOpen = async (call: () => Promise<unknown>): Promise<unknown> => {
    watching += 1
    if (watching === 1) watchIdle()
    const release = (): void => {
      watching -= 1
      if (watching === 0) watchIdle()
    }
    const output = await call().catch((error: unknown) => {
      release()
      throw error
    })
    if (!isEventIterator(output)) {
      release()
      return output
    }
    return heldWhileOpen(output, release)
  }

  const deliver = async (raw: unknown): Promise<void> => {
    try {
      const decoded = decodePeerMessage(peerFrame(raw))
      if (!decoded.matched || !isServerPeerSendMessage(decoded.message)) throw clientErrors.NOT_AN_RPC_FRAME()
      await peer.message(decoded.message)
    } catch (error) {
      log.error({message: '[conciv] the dev server sent a frame the rpc client could not read', cause: error})
      await closePeer(error)
    }
  }

  const connectAttempt = (attempt: number): void => {
    endAttempt()
    const listening = new AbortController()
    let ws: WebSocket | undefined
    let openTimer: ReturnType<typeof setTimeout> | undefined
    const end = (): void => {
      listening.abort()
      clearTimeout(openTimer)
      ws?.close(NORMAL_CLOSE_CODE)
    }
    const closed = (code: number): void => {
      if (listening.signal.aborted) return
      end()
      dispatch({type: 'socket-closed', attempt, code})
    }
    endAttempt = end
    const sourcing = engineToken ?? (engineTokenSource && sourcedToken(engineTokenSource, log))
    void Promise.resolve(sourcing).then((token) => {
      if (listening.signal.aborted) return
      const socket = new WebSocket(rpcSocketUrl(key, token))
      const {signal} = listening
      ws = socket
      live = socket
      socket.binaryType = 'arraybuffer'
      openTimer = setTimeout(() => closed(ABNORMAL_CLOSE_CODE), timings.openTimeoutMs)
      socket.addEventListener(
        'open',
        () => {
          clearTimeout(openTimer)
          dispatch({type: 'socket-opened', attempt})
        },
        {signal},
      )
      socket.addEventListener(
        'message',
        (message) => {
          watchIdle()
          delivering = delivering.then(() => deliver(message.data))
        },
        {signal},
      )
      socket.addEventListener('close', (event) => closed(event.code), {signal})
      socket.addEventListener('error', () => closed(ABNORMAL_CLOSE_CODE), {signal})
    })
  }

  const checkHealth = async (attempt: number): Promise<void> => {
    healthCheck?.abort()
    const checking = new AbortController()
    healthCheck = checking
    const answered = await fetch(`${key}${HEALTH_PATH}`, {
      signal: AbortSignal.any([checking.signal, AbortSignal.timeout(timings.openTimeoutMs)]),
    })
      .then((response) => response.json())
      .then(
        (health) => EngineHealthSchema.safeParse(health).success,
        () => false,
      )
    if (!checking.signal.aborted)
      dispatch(answered ? {type: 'health-answered', attempt} : {type: 'health-unanswered', attempt})
  }

  const sendTrustFrame = (token: string): void => {
    try {
      live?.send(JSON.stringify({type: SOCKET_TRUST_FRAME, token, page: page?.()}))
    } catch (error) {
      log.error({message: '[conciv] the trust frame could not be sent', cause: error})
    }
  }

  const perform = (effect: ConnectionEffect): void => {
    switch (effect.type) {
      case 'schedule-retry': {
        clearTimeout(retryTimer)
        const due: PageEvent = {type: 'retry-due', attempt: effect.attempt}
        if (effect.delayMs === 0) return dispatch(due)
        retryTimer = setTimeout(() => dispatch(due), effect.delayMs)
        return
      }
      case 'check-health':
        return void checkHealth(effect.attempt)
      case 'open-socket':
        return connectAttempt(effect.attempt)
      case 'close-socket':
        healthCheck?.abort()
        return endAttempt()
      case 'close-peer':
        return void closePeer(engineUnreachable(CONNECTION_CLOSED_MESSAGE))
      case 'send-trust-frame':
        return sendTrustFrame(effect.token)
      case 'schedule-uptime':
        clearTimeout(uptimeTimer)
        uptimeTimer = setTimeout(() => dispatch({type: 'uptime-reached', attempt: effect.attempt}), MIN_UPTIME_MS)
        return
      case 'publish':
        for (const listener of signalListeners) safely(listener, effect.signal)
        return
      case 'ask-trust':
        return void requestTrust(false)
      case 'check-stored-token':
        return void requestTrust(true)
      case 'store-token':
        return storeToken(key, effect.token, log)
      case 'forget-token':
        return forgetToken(key, effect.token, log)
      default: {
        const unhandled: never = effect
        return unhandled
      }
    }
  }

  const refused = async <E>(error: E, credential: string | undefined): Promise<E> => {
    if (unauthorized(error)) dispatch({type: 'unauthorized', token: credential})
    return error
  }

  const retriable = (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): boolean =>
    !disposed() && options.signal?.aborted !== true && !(options.error instanceof ORPCError)

  const streamRetriable = async (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): Promise<boolean> => {
    if (!unauthorized(options.error)) return retriable(options)
    await refused(options.error, current().token)
    return !disposed() && options.signal?.aborted !== true
  }

  const callRetryDelayMs = (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): number =>
    options.error instanceof ORPCError && !unauthorized(options.error)
      ? Math.min(timings.connectionLossRetryDelayMs * 2 ** (options.attempt - 1), timings.engineErrorRetryMaxDelayMs)
      : timings.connectionLossRetryDelayMs

  const retryDelay = async (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): Promise<number> => {
    if (unauthorized(options.error)) await trustedAgain(trust, options.signal)
    if (isStreamingCall(options.path)) await reopened(options.signal)
    else await new Promise((resolve) => setTimeout(resolve, callRetryDelayMs(options)))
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
    if (call.path.join('.') !== EVENT_STREAM_PATH || !isEventIterator(output)) return output
    return endedAsDrop(output, call.signal)
  }

  const eventStreamEnd: StandardLinkPlugin<RpcClientContext> = {
    name: 'conciv-event-stream-end',
    before: [RETRY_PLUGIN],
    init: (options) => ({...options, interceptors: [...(options.interceptors ?? []), endedInterceptor]}),
  }

  const unauthorizedInterceptor: StandardLinkInterceptor<RpcClientContext> = async (options) => {
    const sent = current().token
    const output = await options.next().catch(async (error: unknown) => {
      throw await refused(error, sent)
    })
    if (!isEventIterator(output)) return output
    return wrapAsyncIteratorPreservingEventMeta(output, {mapError: (error) => refused(error, current().token)})
  }

  const unauthorizedMapping: StandardLinkPlugin<RpcClientContext> = {
    name: 'conciv-unauthorized',
    after: [RETRY_PLUGIN],
    init: (options) => ({...options, interceptors: [unauthorizedInterceptor, ...(options.interceptors ?? [])]}),
  }

  const socketTransport: StandardLinkTransport<RpcClientContext> = {
    send: async (request) => {
      await settled(request.signal)
      request.signal?.throwIfAborted()
      if (current().socket !== 'open') throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
      return peer.request(request)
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

  const rpc = new StandardLink<RpcClientContext>(new RPCLinkCodec({headers: sessionHeaders}), socketTransport, {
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
      dispatch({type: 'call-started'})
      if (isStreamingCall(path))
        return watchedWhileOpen(() =>
          rpc.call(path, input, {
            ...options,
            context: {shouldRetry: streamRetriable, ...options.context, ...announcedRetry(options.context.onRetry)},
          }),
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
        if (disposed() || !(await callerRetries(attempt))) return false
        if (unauthorized(attempt.error)) await refused(attempt.error, current().token)
        return true
      }
      return rpc.call(path, input, {...options, context: {...options.context, shouldRetry}})
    },
  }

  const auth = createORPCClient<RouterContractClient<typeof contract, RpcClientContext>>(link).auth

  const authDeadline = (): {signal: AbortSignal} => ({signal: AbortSignal.timeout(timings.authTimeoutMs)})

  const socketOpen = async (): Promise<void> => {
    dispatch({type: 'call-started'})
    const reached = await until(
      (next) => next.socket === 'open' || next.socket === 'disposed' || (next.socket === 'waiting' && next.retries > 0),
    )
    if (reached?.socket === 'waiting') throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
  }

  const trustAnswer = async (token: string): Promise<boolean> => {
    try {
      await socketOpen()
      return (await auth.trust({token}, {context: {retry: 0}, ...authDeadline()})).trusted
    } catch (error) {
      if (unauthorized(error)) return false
      throw error
    }
  }

  const settle = (token: string, trusted: boolean): boolean => {
    dispatch(trusted ? {type: 'trusted', token} : {type: 'trust-refused', token})
    return trusted
  }

  const askWithToken = async (token: string): Promise<boolean> => settle(token, await trustAnswer(token))

  const askHeldThenSource = async (held: string, source: EngineTokenSource, storedOnly: boolean): Promise<boolean> => {
    if (await trustAnswer(held)) return settle(held, true)
    if (storedOnly) return false
    const sourced = await sourcedToken(source, log)
    if (sourced === undefined) return settle(held, false)
    if (await trustAnswer(sourced)) return settle(sourced, true)
    settle(held, false)
    return settle(sourced, false)
  }

  const ask = async (storedOnly: boolean): Promise<boolean> => {
    try {
      const held = current().token ?? readStoredToken(key, log) ?? ''
      if (engineTokenSource === undefined) return await askWithToken(held)
      return await askHeldThenSource(held, engineTokenSource, storedOnly)
    } catch (error) {
      if (disposed()) return false
      log.error({message: '[conciv] the dev server could not be reached for the trust check', cause: error})
      dispatch({type: 'trust-unanswered'})
      return false
    }
  }

  const pending = (asked: () => Promise<boolean>): Promise<boolean> => {
    const answer = Promise.resolve()
      .then(asked)
      .finally(() => {
        if (asking === answer) asking = undefined
      })
    asking = answer
    return answer
  }

  const requestTrust = async (storedOnly: boolean): Promise<boolean> => {
    if (current().trust === 'trusted') return true
    return (asking ?? pending(() => ask(storedOnly))).catch(() => false)
  }

  const trust: EngineTrust = {
    isTrusted: () => current().trust === 'trusted',
    status: () => current().trust,
    subscribe: (listener) => {
      const onSignal = (signal: ConnectionSignal): void => {
        if (signal.type === 'status') listener(signal.status, signal.previous)
      }
      signalListeners.add(onSignal)
      return () => signalListeners.delete(onSignal)
    },
    requestTrust: (options = {}) => requestTrust(options.storedOnly ?? false),
    requestTrustWithToken: (token) => pending(() => askWithToken(token)),
    requestTrustWithCode: async (code) => {
      const result = await auth.exchange({code}, authDeadline())
      if ('token' in result) dispatch({type: 'trusted', token: result.token})
      return result
    },
    requestAuthCode: async (options = {}) => {
      await auth.requestCode({reissue: options.reissue ?? false}, authDeadline())
    },
  }

  const onStorage = (event: StorageEvent): void => {
    if (event.key === tokenStorageKey(key) && event.newValue !== null) dispatch({type: 'token-stored'})
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)

  dispatch(pageFocus(focusManager.isFocused()))
  const stopFocus = focusManager.subscribe((focused) => dispatch(pageFocus(focused)))

  return {
    link,
    trust,
    reset: () => dispatch({type: 'reset-requested'}),
    subscribeReachability: (listener) => {
      let reachable: boolean | undefined
      const follow = (next: ConnectionState): void => {
        if (next.attempt === 0 || (next.socket === 'open') === reachable) return
        reachable = next.socket === 'open'
        safely(listener, reachable)
      }
      follow(state)
      stateListeners.add(follow)
      return () => stateListeners.delete(follow)
    },
    version: async () => (await fetch(`${key}${HEALTH_PATH}`)).headers.get(CONCIV_VERSION_HEADER),
    dispose: () => {
      dispatch({type: 'disposed'})
      clearTimeout(retryTimer)
      clearTimeout(uptimeTimer)
      watching = 0
      watchIdle()
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
      stopFocus()
    },
  }
}
