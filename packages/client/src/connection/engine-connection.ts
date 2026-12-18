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
import {createEffectClient} from '@orpc/effect'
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
import {
  Clock,
  Deferred,
  Duration,
  Effect,
  Exit,
  FiberHandle,
  Match,
  Option,
  PubSub,
  Queue,
  RcRef,
  Ref,
  Scope,
  Semaphore,
  Stream,
  SubscriptionRef,
} from 'effect'
import {Socket} from 'effect/socket'
import {focusManager} from '@tanstack/query-core'
import {
  CONCIV_HARNESS_SESSION_HEADER,
  CONCIV_CLIENT_HEADER,
  CONCIV_ORIGIN_HEADER,
  CONCIV_SESSION_HEADER,
  type HarnessSessionId,
} from '@conciv/types/chat-types'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM, CONCIV_VERSION_HEADER, RPC_WS_PATH} from '@conciv/types/rpc-types'
import {contract, contractCode, SOCKET_TRUST_FRAME, type ExchangeResult} from '@conciv/protocol'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {EvlogError} from 'evlog'
import {z} from 'zod'
import {
  createConnectionState,
  defaultEngineConnectionTimings,
  transitionPage,
  type ConnectionEffect,
  type ConnectionEvent,
  type ConnectionSignal,
  type ConnectionState,
  type EngineConnectionTimings,
  type PageEvent,
  type TrustStatus,
} from './engine-connection-machine.js'
import {clientErrors, engineErrors} from '@conciv/errors'
import {Log} from '@internal/log'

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
  readonly present: (page: PageSource) => () => void
  readonly reset: () => void
  readonly subscribeReachability: (listener: ReachabilityListener) => () => void
  readonly version: () => Promise<string | null>
}

const MIN_UPTIME = Duration.seconds(1)
const NORMAL_CLOSE_CODE = 1000
const ABNORMAL_CLOSE_CODE = 1006
const WEBSOCKET_OPEN = 1
const NO_ENGINE_TOKEN = ''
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

function storageEffect<A>(io: () => A, fallback: A): Effect.Effect<A> {
  return Effect.try({try: io, catch: (error) => error}).pipe(
    Effect.catch((error) =>
      storageRefused(error)
        ? Effect.succeed(fallback)
        : Log.error('[conciv] the engine token storage failed', {cause: error}).pipe(Effect.as(fallback)),
    ),
  )
}

function tokenStorageKey(key: string): string {
  return `${TOKEN_STORAGE_PREFIX}${key}`
}

function readStoredToken(key: string): Effect.Effect<string | undefined> {
  return storageEffect(() => tokenStorage()?.getItem(tokenStorageKey(key)) ?? undefined, undefined)
}

function storeToken(key: string, token: string): Effect.Effect<void> {
  return storageEffect(() => tokenStorage()?.setItem(tokenStorageKey(key), token), undefined)
}

function storedTokens(key: string): Stream.Stream<StorageEvent> {
  return Stream.fromEventListener<StorageEvent>(window, 'storage').pipe(
    Stream.filter((event) => event.key === tokenStorageKey(key) && event.newValue !== null),
  )
}

function pageFocus(focused: boolean): PageEvent {
  return focused ? {type: 'page-visible'} : {type: 'page-hidden'}
}

function focusChanges(): Stream.Stream<boolean> {
  return Stream.callback<boolean>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => focusManager.subscribe((focused) => Queue.offerUnsafe(queue, focused))),
      (unsubscribe) => Effect.sync(unsubscribe),
    ),
  )
}

function forgetToken(key: string, token: string): Effect.Effect<void> {
  return readStoredToken(key).pipe(
    Effect.flatMap((stored) =>
      stored === token ? storageEffect(() => tokenStorage()?.removeItem(tokenStorageKey(key)), undefined) : Effect.void,
    ),
  )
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

function peerFrame(raw: string | Uint8Array): string | Uint8Array<ArrayBuffer> {
  return typeof raw === 'string' ? raw : Uint8Array.from(raw)
}

function closeCode(error: Socket.SocketError): number {
  return error.reason instanceof Socket.SocketCloseError ? error.reason.code : ABNORMAL_CLOSE_CODE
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

function isEventIterator(value: unknown): value is AsyncIteratorObject<unknown, unknown, void> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value
}

function unauthorized(error: unknown): boolean {
  return error instanceof ORPCError && error.code === contractCode(engineErrors.UNAUTHORIZED)
}

function untilAborted(signal: AbortSignal | undefined): Effect.Effect<void> {
  if (signal === undefined) return Effect.never
  return Effect.callback<void>((resume) => {
    if (signal.aborted) return resume(Effect.void)
    const settle = (): void => resume(Effect.void)
    signal.addEventListener('abort', settle, {once: true})
    return Effect.sync(() => signal.removeEventListener('abort', settle))
  })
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

function sourcedToken(source: EngineTokenSource): Effect.Effect<string | undefined> {
  return Effect.tryPromise({try: source, catch: (error) => error}).pipe(
    Effect.catch((error) =>
      Log.error('[conciv] the host could not provide an engine token', {cause: error}).pipe(Effect.as(undefined)),
    ),
  )
}

export const makeEngineConnection = Effect.fn('EngineConnection.make')(function* (
  key: string,
  timings: EngineConnectionTimings = defaultEngineConnectionTimings,
  engineToken?: string,
  engineTokenSource?: EngineTokenSource,
) {
  const services = yield* Effect.context<never>()
  const run = Effect.runPromiseWith(services)
  const runNow = Effect.runSyncWith(services)
  const runDetached = Effect.runForkWith(services)
  const lifetime = yield* Effect.scope
  const makeWebSocket = yield* Socket.WebSocketConstructor
  const live = yield* Ref.make(Option.none<Socket.WebSocketLike>())
  const connectToken = Effect.gen(function* () {
    if (engineToken !== undefined) return engineToken
    return engineTokenSource === undefined ? undefined : yield* sourcedToken(engineTokenSource)
  })
  const socket = yield* Socket.fromWebSocket(
    Effect.acquireRelease(
      connectToken.pipe(
        Effect.map((token) => makeWebSocket(rpcSocketUrl(key, token))),
        Effect.tap((ws) => Ref.set(live, Option.some(ws))),
      ),
      (ws) => Effect.sync(() => ws.close(NORMAL_CLOSE_CODE)),
    ),
    {openTimeout: Duration.millis(timings.openTimeoutMs)},
  )
  const writer = yield* socket.writer
  const state = yield* SubscriptionRef.make(createConnectionState(yield* readStoredToken(key), timings))
  const signals = yield* PubSub.unbounded<ConnectionSignal>()
  const attempts = yield* FiberHandle.make<void, never>()
  const healthChecks = yield* FiberHandle.make<void, never>()
  const retryTimer = yield* FiberHandle.make<void, never>()
  const uptimeTimer = yield* FiberHandle.make<void, never>()
  const asking = yield* Ref.make(Option.none<Deferred.Deferred<boolean, unknown>>())
  const transitions = yield* Semaphore.make(1)
  const frames = yield* PubSub.sliding<void>(1)
  const visible = yield* Ref.make(true)
  const shown = yield* Ref.make(Option.none<PageSource>())

  const current = (): ConnectionState => SubscriptionRef.getUnsafe(state)
  const disposed = (): boolean => current().socket === 'disposed'

  const dispatch = (event: PageEvent): Effect.Effect<void> =>
    transitions.withPermits(1)(
      Effect.gen(function* () {
        const before = yield* SubscriptionRef.get(state)
        const next = transitionPage({connection: before, visible: yield* Ref.get(visible)}, event)
        yield* Ref.set(visible, next.state.visible)
        if (next.state.connection !== before) yield* SubscriptionRef.set(state, next.state.connection)
        yield* Effect.forEach(next.effects, perform, {discard: true})
      }),
    )

  const writeIfOpen = (data: string | Uint8Array<ArrayBuffer>): Effect.Effect<boolean, Socket.SocketError> =>
    transitions.withPermits(1)(
      Effect.gen(function* () {
        const ws = yield* Ref.get(live)
        const open = current().socket === 'open' && Option.exists(ws, (held) => held.readyState === WEBSOCKET_OPEN)
        if (!open) return false
        yield* writer.write(data)
        return true
      }),
    )

  const settled = (signal: AbortSignal | undefined): Effect.Effect<void> =>
    Effect.gen(function* () {
      yield* dispatch({type: 'socket-needed'})
      const start = yield* SubscriptionRef.get(state)
      if (start.socket === 'open' || start.socket === 'disposed') return
      yield* SubscriptionRef.changes(state).pipe(
        Stream.filter(
          (next) =>
            next.socket === 'open' ||
            next.socket === 'closed' ||
            next.socket === 'disposed' ||
            next.attempt !== start.attempt,
        ),
        Stream.runHead,
      )
    }).pipe(Effect.raceFirst(untilAborted(signal)))

  const reopened = (signal: AbortSignal | undefined): Effect.Effect<void> =>
    SubscriptionRef.changes(state).pipe(
      Stream.filter((next) => next.socket === 'open' || next.socket === 'disposed'),
      Stream.runHead,
      Effect.asVoid,
      Effect.raceFirst(untilAborted(signal)),
    )

  const sendFrame = async (message: ClientPeerSendMessage): Promise<void> => {
    const encoded = await encodePeerMessage(message)
    const cancelling = message.kind === 'cancel'
    if (!cancelling) await run(settled(undefined))
    const written = await run(writeIfOpen(encoded))
    if (!written && !cancelling) throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
  }

  const peer = new ClientPeer(sendFrame)

  const closePeer = (reason: unknown): Effect.Effect<void> =>
    Effect.tryPromise({try: () => peer.close(reason), catch: (error) => error}).pipe(
      Effect.catch((error) => Log.error('[conciv] the rpc peer did not close cleanly', {cause: error})),
    )

  const idleWatch = yield* RcRef.make({
    acquire: PubSub.subscribe(frames).pipe(
      Effect.flatMap((received) =>
        PubSub.take(received).pipe(
          Effect.timeoutOption(Duration.millis(timings.idleTimeoutMs)),
          Effect.flatMap((frame) => (Option.isNone(frame) ? dispatch({type: 'stalled'}) : Effect.void)),
          Effect.forever,
          Effect.forkScoped,
        ),
      ),
      Effect.asVoid,
    ),
  })

  const watchedWhileOpen = async (call: () => Promise<unknown>): Promise<unknown> => {
    const held = Scope.makeUnsafe()
    const release = (): void => {
      runDetached(Scope.close(held, Exit.void))
    }
    runNow(Scope.provide(RcRef.get(idleWatch), held))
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

  const deliver = (raw: string | Uint8Array): Effect.Effect<void> =>
    PubSub.publish(frames, undefined).pipe(
      Effect.andThen(
        Effect.tryPromise({
          try: async () => {
            const decoded = decodePeerMessage(peerFrame(raw))
            if (!decoded.matched || !isServerPeerSendMessage(decoded.message)) throw clientErrors.NOT_AN_RPC_FRAME()
            await peer.message(decoded.message)
          },
          catch: (error) => error,
        }),
      ),
      Effect.catch((error) =>
        Log.error('[conciv] the dev server sent a frame the rpc client could not read', {cause: error}).pipe(
          Effect.andThen(closePeer(error)),
        ),
      ),
    )

  const connectAttempt = (attempt: number): Effect.Effect<void> =>
    Effect.scoped(
      Effect.gen(function* () {
        const reader = yield* socket.reader
        yield* dispatch({type: 'socket-opened', attempt})
        return yield* reader.pull.pipe(
          Effect.flatMap((chunk) => Effect.forEach(chunk, deliver, {discard: true})),
          Effect.forever,
        )
      }).pipe(Effect.catch((error) => dispatch({type: 'socket-closed', attempt, code: closeCode(error)}))),
    )

  const checkHealth = (attempt: number): Effect.Effect<void> =>
    Effect.tryPromise({
      try: async (signal) => (await fetch(`${key}${HEALTH_PATH}`, {signal})).json(),
      catch: (error) => error,
    }).pipe(
      Effect.map((health) => EngineHealthSchema.safeParse(health).success),
      Effect.timeout(Duration.millis(timings.openTimeoutMs)),
      Effect.catch(() => Effect.succeed(false)),
      Effect.flatMap((answered) =>
        dispatch(answered ? {type: 'health-answered', attempt} : {type: 'health-unanswered', attempt}),
      ),
    )

  const sendTrustFrame = (token: string | undefined) =>
    Ref.get(shown).pipe(
      Effect.flatMap((page) => Effect.try(() => Option.getOrUndefined(page)?.())),
      Effect.catch((error) =>
        Log.error('[conciv] the page could not be read for the trust frame', {cause: error}).pipe(
          Effect.as<BrowserTab | undefined>(undefined),
        ),
      ),
      Effect.flatMap((page) =>
        writer.write(JSON.stringify({type: SOCKET_TRUST_FRAME, token: token ?? NO_ENGINE_TOKEN, page})),
      ),
      Effect.catch((error) => Log.error('[conciv] the trust frame could not be sent', {cause: error})),
    )

  const sendWhenOpen = Effect.suspend(() => {
    const held = current()
    return held.socket === 'open' ? sendTrustFrame(held.token) : Effect.void
  })

  const presentPage = (page: PageSource): Effect.Effect<void> =>
    Ref.set(shown, Option.some(page)).pipe(
      Effect.andThen(dispatch({type: 'socket-needed'})),
      Effect.andThen(sendWhenOpen),
    )

  const after = (delay: Duration.Duration, event: ConnectionEvent) =>
    Effect.andThen(Duration.isZero(delay) ? Effect.void : Effect.sleep(delay), dispatch(event))

  const perform = (effect: ConnectionEffect): Effect.Effect<void> =>
    Match.value(effect).pipe(
      Match.discriminatorsExhaustive('type')({
        'schedule-retry': (retry) =>
          FiberHandle.run(
            retryTimer,
            after(Duration.millis(retry.delayMs), {type: 'retry-due', attempt: retry.attempt}),
            {startImmediately: true},
          ).pipe(Effect.asVoid),
        'check-health': (checking) =>
          FiberHandle.run(healthChecks, checkHealth(checking.attempt), {startImmediately: true}).pipe(Effect.asVoid),
        'open-socket': (opening) =>
          FiberHandle.run(attempts, connectAttempt(opening.attempt), {startImmediately: true}).pipe(Effect.asVoid),
        'close-socket': () => Effect.andThen(FiberHandle.clear(healthChecks), FiberHandle.clear(attempts)),
        'close-peer': () => closePeer(engineUnreachable(CONNECTION_CLOSED_MESSAGE)),
        'send-trust-frame': (trustFrame) => sendTrustFrame(trustFrame.token),
        'schedule-uptime': (uptime) =>
          FiberHandle.run(uptimeTimer, after(MIN_UPTIME, {type: 'uptime-reached', attempt: uptime.attempt}), {
            startImmediately: true,
          }).pipe(Effect.asVoid),
        publish: (published) => PubSub.publish(signals, published.signal).pipe(Effect.asVoid),
        'ask-trust': () => Effect.forkIn(requestTrust(false), lifetime).pipe(Effect.asVoid),
        'check-stored-token': () => Effect.forkIn(requestTrust(true), lifetime).pipe(Effect.asVoid),
        'store-token': (stored) => storeToken(key, stored.token),
        'forget-token': (forgotten) => forgetToken(key, forgotten.token),
      }),
    )

  const follow = <A>(
    source: Effect.Effect<Stream.Stream<A>, never, Scope.Scope>,
    handle: (value: A) => void,
  ): (() => void) => {
    const scope = Scope.makeUnsafe()
    runNow(
      Scope.provide(
        source.pipe(
          Effect.flatMap((values) =>
            values.pipe(
              Stream.runForEach((value) =>
                Effect.try({try: () => handle(value), catch: (error) => error}).pipe(
                  Effect.catch((error) => Log.error('[conciv] a connection listener failed', {cause: error})),
                ),
              ),
              Effect.forkScoped,
            ),
          ),
        ),
        scope,
      ),
    )
    return () => {
      runDetached(Scope.close(scope, Exit.void))
    }
  }

  const listen = (handle: (signal: ConnectionSignal) => void): (() => void) =>
    follow(Effect.map(PubSub.subscribe(signals), Stream.fromSubscription), handle)

  const reachability = SubscriptionRef.changes(state).pipe(
    Stream.filter((next) => next.attempt > 0),
    Stream.map((next) => next.socket === 'open'),
    Stream.changes,
  )

  const refused = async <E>(error: E, credential: string | undefined): Promise<E> => {
    if (unauthorized(error)) await run(dispatch({type: 'unauthorized', token: credential}))
    return error
  }

  const now = (): number => runNow(Clock.currentTimeMillis)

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
    if (!isStreamingCall(options.path))
      return run(Effect.sleep(Duration.millis(callRetryDelayMs(options))).pipe(Effect.as(0)))
    return run(reopened(options.signal).pipe(Effect.as(0)))
  }

  async function* endedAsDrop(output: AsyncIteratorObject<unknown, unknown, void>, signal: AbortSignal | undefined) {
    yield* output
    if (signal?.aborted === true) return
    await run(dispatch({type: 'stream-ended'}))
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
      await run(settled(request.signal))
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
      runDetached(dispatch({type: 'socket-needed'}))
      if (isStreamingCall(path))
        return watchedWhileOpen(() =>
          rpc.call(path, input, {
            ...options,
            context: {shouldRetry: streamRetriable, ...options.context, ...announcedRetry(options.context.onRetry)},
          }),
        )
      const deadline = now() + timings.callDeadlineMs
      const asked = options.context.shouldRetry
      const callerRetries = async (
        attempt: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>,
      ): Promise<boolean> => {
        if (asked === undefined) return now() < deadline && retriable(attempt)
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

  const auth = createEffectClient(createORPCClient<RouterContractClient<typeof contract, RpcClientContext>>(link)).auth

  const answered = <A>(call: Effect.Effect<A, unknown>): Effect.Effect<A, unknown> =>
    call.pipe(Effect.timeout(Duration.millis(timings.authTimeoutMs)))

  const socketOpen = dispatch({type: 'socket-needed'}).pipe(
    Effect.andThen(
      SubscriptionRef.changes(state).pipe(
        Stream.filter(
          (next) =>
            next.socket === 'open' || next.socket === 'disposed' || (next.socket === 'waiting' && next.retries > 0),
        ),
        Stream.runHead,
      ),
    ),
    Effect.flatMap((reached) =>
      Option.exists(reached, (next) => next.socket === 'waiting')
        ? Effect.fail(engineUnreachable(SOCKET_NOT_OPEN_MESSAGE))
        : Effect.void,
    ),
  )

  const trustAnswer = (token: string): Effect.Effect<boolean, unknown> =>
    socketOpen.pipe(
      Effect.andThen(answered(auth.trust({token}, {context: {retry: 0}}))),
      Effect.map(({trusted}) => trusted),
      Effect.catchIf(unauthorized, () => Effect.succeed(false)),
    )

  const settle = (token: string, trusted: boolean): Effect.Effect<boolean> =>
    dispatch(trusted ? {type: 'trusted', token} : {type: 'trust-refused', token}).pipe(Effect.as(trusted))

  const askWithToken = (token: string): Effect.Effect<boolean, unknown> =>
    trustAnswer(token).pipe(Effect.flatMap((trusted) => settle(token, trusted)))

  const askHeldThenSource = (held: string, source: EngineTokenSource, storedOnly: boolean) =>
    Effect.gen(function* () {
      if (yield* trustAnswer(held)) return yield* settle(held, true)
      if (storedOnly) return false
      const sourced = yield* sourcedToken(source)
      if (sourced === undefined) return yield* settle(held, false)
      if (yield* trustAnswer(sourced)) return yield* settle(sourced, true)
      yield* settle(held, false)
      return yield* settle(sourced, false)
    })

  const ask = (storedOnly: boolean): Effect.Effect<boolean> =>
    Effect.gen(function* () {
      const held = current().token ?? (yield* readStoredToken(key)) ?? ''
      const source = engineTokenSource
      if (source === undefined) return yield* askWithToken(held)
      return yield* askHeldThenSource(held, source, storedOnly)
    }).pipe(
      Effect.catch((error) =>
        Log.error('[conciv] the dev server could not be reached for the trust check', {cause: error}).pipe(
          Effect.andThen(dispatch({type: 'trust-unanswered'})),
          Effect.as(false),
        ),
      ),
    )

  const pending = (asked: Effect.Effect<boolean, unknown>): Effect.Effect<Deferred.Deferred<boolean, unknown>> =>
    Effect.gen(function* () {
      const answer = yield* Deferred.make<boolean, unknown>()
      yield* Ref.set(asking, Option.some(answer))
      const clear = Ref.update(asking, (held) => (Option.isSome(held) && held.value === answer ? Option.none() : held))
      yield* asked.pipe(
        Effect.onExit((exit) => Deferred.done(answer, exit)),
        Effect.ensuring(clear),
        Effect.forkIn(lifetime),
      )
      return answer
    })

  const requestTrust = (storedOnly: boolean): Effect.Effect<boolean> =>
    Effect.gen(function* () {
      if (current().trust === 'trusted') return true
      const inFlight = yield* Ref.get(asking)
      const answer = Option.isSome(inFlight) ? inFlight.value : yield* pending(ask(storedOnly))
      return yield* Deferred.await(answer).pipe(Effect.catchCause(() => Effect.succeed(false)))
    })

  const trust: EngineTrust = {
    isTrusted: () => current().trust === 'trusted',
    status: () => current().trust,
    subscribe: (listener) =>
      listen((signal) => {
        if (signal.type === 'status') listener(signal.status, signal.previous)
      }),
    requestTrust: (options = {}) => run(requestTrust(options.storedOnly ?? false)),
    requestTrustWithToken: (token) => run(pending(askWithToken(token)).pipe(Effect.flatMap(Deferred.await))),
    requestTrustWithCode: (code) =>
      run(
        answered(auth.exchange({code})).pipe(
          Effect.tap((result) => (result.type === 'trusted' ? dispatch(result) : Effect.void)),
        ),
      ),
    requestAuthCode: (options = {}) =>
      run(answered(auth.requestCode({reissue: options.reissue ?? false})).pipe(Effect.asVoid)),
  }

  if (typeof window !== 'undefined')
    yield* storedTokens(key).pipe(
      Stream.runForEach(() => dispatch({type: 'token-stored'})),
      Effect.forkIn(lifetime),
    )

  yield* dispatch(pageFocus(focusManager.isFocused()))
  yield* focusChanges().pipe(
    Stream.runForEach((focused) => dispatch(pageFocus(focused))),
    Effect.forkIn(lifetime),
  )

  yield* Effect.addFinalizer(() => dispatch({type: 'disposed'}))

  const connection: EngineConnection = {
    link,
    trust,
    present: (page) => {
      runDetached(presentPage(page))
      return () => {
        runDetached(
          Ref.update(shown, (held) => (Option.exists(held, (source) => source === page) ? Option.none() : held)).pipe(
            Effect.andThen(sendWhenOpen),
          ),
        )
      }
    },
    reset: () => {
      runDetached(dispatch({type: 'reset-requested'}))
    },
    subscribeReachability: (listener) => follow(Effect.succeed(reachability), listener),
    version: async () => (await fetch(`${key}${HEALTH_PATH}`)).headers.get(CONCIV_VERSION_HEADER),
  }
  return connection
})
