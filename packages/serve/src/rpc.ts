import {z} from 'zod'
import {valid} from 'semver'
import {Log} from '@internal/log/effect'
import {ServerResponse} from 'node:http'
import type {RequestLogger} from 'evlog'
import {RPCHandler} from '@orpc/server/fetch'
import type {Context, MiddlewareHandler} from 'hono'
import type {UnitRuntime} from '@internal/log/server'
import {Cause, Deferred, Effect, Exit, Scope} from 'effect'
import type {WSContext, WSEvents, WSMessageReceive} from 'hono/ws'
import {catalogError, causeFrom, serveErrors} from '@conciv/errors'
import {type AnyRouter, AsyncIteratorClass, ORPCError} from '@orpc/server'
import type {RPCHandlerCodecOptions, StandardHandlerOptions} from '@orpc/server/standard'
import {type WebSocketLike, RPCHandler as WebsocketRPCHandler} from '@orpc/server/websocket'
import {type EvlogLoggerContext, type LogSettings, requestLogger, rpcEventsPlugin} from '@internal/log/server'
import {CONCIV_VERSION_HEADER, type RpcContext, type RpcHeaders, type RpcSocketTrust} from '@conciv/types/rpc-types'
import {
  ENGINE_ERROR_STATUS,
  failureText,
  SOCKET_TRUST_FRAME,
  type SocketTrustFrame,
  SocketTrustFrameSchema,
} from '@conciv/protocol'

const ADAPTER_REFUSED_STATUS = 500

const SOCKET_OPEN = 1

const REVOKED_MESSAGE = 'this browser is no longer trusted'

const MAX_UNSENT_BYTES = 8 * 1024 * 1024

const SLOW_CONSUMER_MESSAGE = 'the reader fell too far behind the stream'

const UnsentBytesSchema = z.object({bufferedAmount: z.number()})

export const RPC_PREFIX = '/rpc'

const ClientVersionSchema = z
  .string()
  .max(64)
  .refine((value) => valid(value) === value.split('+')[0])
  .optional()
  .catch(undefined)

type ServeContext = RpcContext & EvlogLoggerContext & {reply?: Deferred.Deferred<boolean>}

type RpcHandlerOptions = StandardHandlerOptions<ServeContext> & RPCHandlerCodecOptions<ServeContext>

const TRUST_FRAME_PREFIX = JSON.stringify({type: SOCKET_TRUST_FRAME}).slice(0, -1)

export type UpgradeWebSocket = (createEvents: (c: Context) => WSEvents) => MiddlewareHandler

export type RpcSocketGate = {
  trust: RpcSocketTrust
  engineCaller: boolean
  open: (socket: Pick<WSContext<unknown>, 'close'>) => void
  present: (frame: SocketTrustFrame) => void
  close: () => void
}

function rpcConnectionContext(
  requestUrl: string,
  callerOrigin: string | null,
  engineCaller: boolean,
  headers: RpcHeaders = {},
): RpcContext {
  return {origin: new URL(requestUrl).origin, callerOrigin, engineCaller, headers}
}

type SocketRuntime = UnitRuntime<never> & {scope: Scope.Scope}
type SocketStreams = {
  runtime: SocketRuntime
  scope: Scope.Scope
  revoked: AbortSignal
  refused: Deferred.Deferred<never, ORPCError<'UNAUTHORIZED', unknown>>
  replies: Set<Deferred.Deferred<boolean>>
  unsent: () => number
}

function isEventIterator(value: unknown): value is AsyncIteratorObject<unknown, unknown, void> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value
}

function slowConsumer(): ORPCError<'SLOW_CONSUMER', {capacity: number}> {
  return new ORPCError('SLOW_CONSUMER', {message: SLOW_CONSUMER_MESSAGE, data: {capacity: MAX_UNSENT_BYTES}})
}

function guardedStream(
  stream: AsyncIteratorObject<unknown, unknown, void>,
  streams: SocketStreams,
): AsyncIteratorClass<unknown, unknown> {
  const {runtime} = streams
  const scope = Scope.forkUnsafe(streams.scope, 'sequential')
  const close = Scope.close(scope, Exit.void)
  const release = Effect.tryPromise({
    try: async () => stream.return?.(),
    catch: (cause) => catalogError(cause) ?? serveErrors.STREAM_CLOSE_FAILED(causeFrom(cause)),
  }).pipe(Effect.catch((cause) => Log.error('An RPC event stream failed to close.', {cause})))
  runtime.runSyncInCurrentUnit(Scope.addFinalizer(scope, release))
  const read = Effect.tryPromise({
    try: async () => stream.next(),
    catch: (cause) =>
      cause instanceof ORPCError ? cause : (catalogError(cause) ?? serveErrors.STREAM_READ_FAILED(causeFrom(cause))),
  }).pipe(Effect.raceFirst(Deferred.await(streams.refused)))
  return new AsyncIteratorClass(
    async () => {
      if (streams.unsent() > MAX_UNSENT_BYTES) throw slowConsumer()
      const exit = await runtime.runUnitExit('rpc.stream', read)
      if (Exit.isSuccess(exit)) return exit.value
      if (Cause.hasInterruptsOnly(exit.cause)) return {done: true, value: undefined}
      throw Cause.squash(exit.cause)
    },
    async () => {
      const exit = await runtime.runUnitExit('rpc.close', close)
      if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) throw Cause.squash(exit.cause)
    },
  )
}

function endedOnRevoke(signal: AbortSignal | undefined, streams: SocketStreams | undefined): AbortSignal | undefined {
  if (streams === undefined) return signal
  return AbortSignal.any(signal === undefined ? [streams.revoked] : [signal, streams.revoked])
}

function abortedOnLeave(signal: AbortSignal | undefined): AbortSignal | undefined {
  if (signal === undefined) return undefined
  const left = new AbortController()
  const leave = (): void => {
    const {reason} = signal
    left.abort(new DOMException(reason instanceof Error ? reason.message : String(reason), 'AbortError'))
  }
  if (signal.aborted) leave()
  else signal.addEventListener('abort', leave, {once: true})
  return left.signal
}

type RpcCallContext = (logger: RequestLogger | undefined) => Promise<object>

type RpcHandlerSetup = {
  callContext?: RpcCallContext
  events?: LogSettings.RpcEvents
}

function rpcHandlerOptions(setup: RpcHandlerSetup, streams?: SocketStreams): RpcHandlerOptions {
  const {callContext} = setup
  return {
    errorStatusMap: ENGINE_ERROR_STATUS,
    plugins: [rpcEventsPlugin<ServeContext>(setup.events)],
    routingInterceptors: [
      async (options) =>
        options.next({
          ...options,
          request: {...options.request, signal: endedOnRevoke(abortedOnLeave(options.request.signal), streams)},
          context: {
            ...options.context,
            headers: {...options.context.headers, ...options.request.headers},
            clientVersion: readClientVersion(options.request.headers),
            ...(await callContext?.(requestLogger(options.context))),
          },
        }),
    ],
    clientInterceptors: [
      (options) => {
        if (options.context.socket?.allows(options.path) === false) {
          throw new ORPCError('UNAUTHORIZED', {message: 'this connection is not trusted'})
        }
        return options.next()
      },
      async (options) => {
        const output = await options.next()
        if (streams === undefined || !isEventIterator(output)) return output
        const reply = options.context.reply
        if (reply && !Deferred.isDoneUnsafe(reply)) streams.replies.add(reply)
        return guardedStream(output, streams)
      },
    ],
  }
}

function readClientVersion(headers: RpcHeaders): string | undefined {
  const value = headers[CONCIV_VERSION_HEADER]
  return ClientVersionSchema.parse(Array.isArray(value) ? value[0] : value)
}

export function rpcFetchMiddleware(
  router: AnyRouter,
  options: RpcHandlerSetup & {engineCaller?: (c: Context) => boolean} = {},
): MiddlewareHandler {
  const handler = new RPCHandler<ServeContext>(router, rpcHandlerOptions(options))
  return async (c, next) => {
    const {matched, response} = await handler.handle(c.req.raw, {
      prefix: RPC_PREFIX,
      context: {
        ...rpcConnectionContext(c.req.url, c.req.header('origin') ?? null, options.engineCaller?.(c) ?? false),
        replied: responseWritten(c.env?.outgoing),
      },
    })
    if (matched && response) return c.newResponse(response.body, response)
    await next()
  }
}

function responseWritten(outgoing: unknown): Promise<boolean> | undefined {
  if (!(outgoing instanceof ServerResponse)) return undefined
  if (outgoing.closed) return Promise.resolve(outgoing.writableFinished)
  return new Promise((resolve) => outgoing.once('close', () => resolve(outgoing.writableFinished)))
}

function peerFrame(data: WSMessageReceive): string | ArrayBuffer | null {
  if (typeof data === 'string') return data
  if (data instanceof ArrayBuffer) return data
  return null
}

function trustFrame(frame: string | ArrayBuffer): SocketTrustFrame | null {
  if (typeof frame !== 'string' || !frame.startsWith(TRUST_FRAME_PREFIX)) return null
  const parsed = SocketTrustFrameSchema.safeParse(parsedJson(frame))
  return parsed.success ? parsed.data : null
}

function parsedJson(frame: string): unknown {
  try {
    return JSON.parse(frame)
  } catch {
    return null
  }
}

function upgradeHeaders(c: Context): RpcHeaders {
  return {'user-agent': c.req.header('user-agent')}
}

function unsentBytes(socket: WSContext<unknown> | null): number {
  const raw = UnsentBytesSchema.safeParse(socket?.raw)
  return raw.success ? raw.data.bufferedAmount : 0
}

function peerSocket(held: {socket: WSContext<unknown> | null}): WebSocketLike {
  return {send: (data) => held.socket?.send(data)}
}

export function rpcWebsocketRoute(
  router: AnyRouter,
  options: RpcHandlerSetup & {
    runtime: SocketRuntime
    upgrade: UpgradeWebSocket
    onError?: (message: string) => void
    gate?: (c: Context) => RpcSocketGate
  },
): MiddlewareHandler {
  const route = options.upgrade((c) => {
    const revocation = new AbortController()
    const held: {socket: WSContext<unknown> | null} = {socket: null}
    const {runtime} = options
    const scope = Scope.forkUnsafe(runtime.scope, 'parallel')
    const streams: SocketStreams = {
      runtime,
      scope,
      refused: Deferred.makeUnsafe(),
      revoked: revocation.signal,
      replies: new Set(),
      unsent: () => unsentBytes(held.socket),
    }
    const handler = new WebsocketRPCHandler<ServeContext>(router, rpcHandlerOptions(options, streams))
    const gate = options.gate?.(c)
    const connection = rpcConnectionContext(
      c.req.url,
      c.req.header('origin') ?? null,
      gate?.engineCaller ?? false,
      upgradeHeaders(c),
    )
    const context = gate === undefined ? connection : {...connection, socket: gate.trust}
    const peer = peerSocket(held)
    const closePeer = (): void => {
      handler
        .close(peer)
        .catch((error: unknown) => options.onError?.(`rpc ws peer close failed: ${failureText(error)}`))
    }
    return {
      onOpen: (_event, ws) => {
        held.socket = ws
        gate?.open({
          close: (code, reason) => {
            const refused = new ORPCError('UNAUTHORIZED', {message: REVOKED_MESSAGE})
            revocation.abort(refused)
            Deferred.doneUnsafe(streams.refused, Effect.fail(refused))
            runtime.forkUnit(
              'rpc.revoke',
              Effect.forEach([...streams.replies], (reply) => Deferred.await(reply), {
                concurrency: 'unbounded',
                discard: true,
              }).pipe(Effect.ensuring(Effect.sync(() => ws.close(code, reason))), Effect.forkIn(scope)),
            )
          },
        })
      },
      onMessage: (event, ws) => {
        held.socket = ws
        const frame = peerFrame(event.data)
        if (frame === null) return
        const trust = trustFrame(frame)
        if (trust !== null) {
          gate?.present(trust)
          return
        }
        const reply = Deferred.makeUnsafe<boolean>()
        const replied = runtime
          .runUnitExit('rpc.reply', Deferred.await(reply))
          .then((exit) => Exit.isSuccess(exit) && exit.value)
        const answer = (ok: boolean) => {
          streams.replies.delete(reply)
          Deferred.doneUnsafe(reply, Effect.succeed(ok))
        }
        const refuse = (reason: string): void => {
          answer(false)
          options.onError?.(`rpc ws frame rejected: ${reason}`)
          closePeer()
          ws.close(1011, 'rpc frame rejected')
        }
        handler.message(peer, frame, {context: {...context, replied, reply}}).then(
          ({matched}) => {
            if (!matched) return refuse('not an rpc message')
            answer(ws.readyState === SOCKET_OPEN)
          },
          (error: unknown) => refuse(failureText(error)),
        )
      },
      onClose: () => {
        gate?.close()
        closePeer()
        runtime.forkUnit('rpc.close', Scope.close(scope, Exit.void))
      },
    }
  })
  return async (c, next) => {
    const adapted = {handled: false}
    const response = await route(c, async () => {
      adapted.handled = true
      await next()
    })
    const upgrading = c.req.header('upgrade')?.toLowerCase() === 'websocket'
    const refused = response instanceof Response && response.status === ADAPTER_REFUSED_STATUS
    if (adapted.handled || !upgrading || !refused) return response
    const failure = serveErrors.SPLIT_ADAPTER()
    options.onError?.(`${failure.message} ${failure.fix}`)
    throw failure
  }
}
