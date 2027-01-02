import {once} from 'node:events'
import {Server} from 'node:http'
import type {EvlogError} from 'evlog'
import {Log} from '@internal/log/effect'
import {Deferred, Effect, Result} from 'effect'
import {outsideUnit} from '@internal/log/server'
import {type WebSocket, WebSocketServer} from 'ws'
import {causeFrom, serveErrors} from '@conciv/errors'
import {WS_MAX_PAYLOAD_BYTES} from '@conciv/types/rpc-types'
import {type Http2Bindings, type HttpBindings, serve, type ServerType, upgradeWebSocket} from '@hono/node-server'

export {upgradeWebSocket}
const GRACEFUL_SOCKET_CLOSE_MS = 2_000
const SHUTTING_DOWN_CLOSE_CODE = 1001

export type ServeFetch = (request: Request, env: HttpBindings | Http2Bindings) => Response | Promise<Response>

export type ServeHonoOptions = {
  fetch: ServeFetch
  port?: number
  maxPayload?: number
  gracefulCloseMs?: number
}

export type ServedHono = {
  server: ServerType
  port: number
}

function boundPort(server: ServerType, fallback: number): number {
  const address = server.address()
  return typeof address === 'object' && address !== null ? address.port : fallback
}

const closeFailed = (cause: unknown) => serveErrors.CLOSE_FAILED(causeFrom(cause))

const closeLiveSockets = Effect.fn('core.server.closeLiveSockets')(function* (
  wss: WebSocketServer,
  deadline: AbortSignal,
) {
  const terminated = new Set<WebSocket>()
  let failure: EvlogError | undefined
  while (wss.clients.size > 0 && !deadline.aborted) {
    const sockets = [...wss.clients]
    sockets.forEach((socket) => socket.close(SHUTTING_DOWN_CLOSE_CODE, 'server shutting down'))
    const settled = yield* Effect.all(
      sockets.map((socket) =>
        Effect.tryPromise({try: () => once(socket, 'close', {signal: deadline}), catch: closeFailed}),
      ),
      {concurrency: 'unbounded', mode: 'result'},
    )
    const rejected = settled.find(Result.isFailure)
    if (rejected) {
      failure ??= rejected.failure
      sockets.forEach((socket) => {
        terminated.add(socket)
        socket.terminate()
      })
    }
  }
  wss.clients.forEach((socket) => {
    terminated.add(socket)
    socket.terminate()
  })
  if (terminated.size)
    yield* Log.error('The server forced WebSocket connections to close', {count: terminated.size, cause: failure})
})

const closeServer = Effect.fn('core.server.close')(function* (
  server: ServerType,
  options: {wss: WebSocketServer; grace: number},
) {
  const deadline = AbortSignal.timeout(options.grace)
  const stopped = yield* Deferred.make<void, EvlogError>()
  yield* Effect.try({
    try: () =>
      server.close((error) => Deferred.doneUnsafe(stopped, error ? Effect.fail(closeFailed(error)) : Effect.void)),
    catch: closeFailed,
  })
  const connections = server instanceof Server ? server : undefined
  yield* closeLiveSockets(options.wss, deadline)
  connections?.closeIdleConnections()
  const finished = Deferred.await(stopped)
  yield* Effect.raceFirst(
    Effect.interruptible(Effect.result(finished)),
    Effect.interruptible(
      Effect.callback<void>((resume) => {
        const expire = () => resume(Effect.void)
        if (deadline.aborted) expire()
        else deadline.addEventListener('abort', expire, {once: true})
        return Effect.sync(() => deadline.removeEventListener('abort', expire))
      }),
    ),
  )
  connections?.closeAllConnections()
  yield* finished
}, Effect.uninterruptible)

type AddressInUse = Error & {readonly code: 'EADDRINUSE'}

export function isAddressInUse(error: unknown): error is AddressInUse {
  return error instanceof Error && 'code' in error && error.code === 'EADDRINUSE'
}

const listen = Effect.fn('core.server.listen')(function* (options: ServeHonoOptions) {
  const port = options.port ?? 0
  const failed = (cause: unknown) => serveErrors.LISTEN_FAILED({port, ...causeFrom(cause)})
  const bindError = (cause: unknown): AddressInUse | EvlogError =>
    port !== 0 && isAddressInUse(cause) ? cause : failed(cause)
  const wss = yield* Effect.try({
    try: () => new WebSocketServer({noServer: true, maxPayload: options.maxPayload ?? WS_MAX_PAYLOAD_BYTES}),
    catch: failed,
  })
  const server = yield* Effect.try({
    try: () =>
      outsideUnit(() =>
        serve({
          fetch: options.fetch,
          port,
          hostname: '127.0.0.1',
          websocket: {server: wss},
          overrideGlobalObjects: false,
        }),
      ),
    catch: bindError,
  }).pipe(Effect.onError(() => Effect.sync(() => wss.close())))
  yield* Effect.callback<void, AddressInUse | EvlogError>((resume) => {
    const onListening = () => {
      server.off('error', onError)
      resume(Effect.void)
    }
    const onError = (error: Error) => {
      server.off('listening', onListening)
      resume(Effect.fail(bindError(error)))
    }
    server.once('listening', onListening)
    server.once('error', onError)
  }).pipe(Effect.onError(() => Effect.sync(() => server.close())))
  return {server, port: boundPort(server, port), wss}
})

export const serveHono = Effect.fn('core.server.serve')(function* (options: ServeHonoOptions) {
  const {server, port} = yield* Effect.acquireRelease(listen(options), (bound) =>
    closeServer(bound.server, {wss: bound.wss, grace: options.gracefulCloseMs ?? GRACEFUL_SOCKET_CLOSE_MS}).pipe(
      Effect.tapError((cause) => Log.error('The local server could not close', {cause})),
      Effect.orDie,
    ),
  )
  return {server, port} satisfies ServedHono
})
