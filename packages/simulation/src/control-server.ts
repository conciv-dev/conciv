import type {Router} from '@orpc/server'
import {RPCHandler} from '@orpc/server/websocket'
import {Effect, type Scope} from 'effect'
import {WebSocketServer, type WebSocket} from 'ws'
import {causeFrom, simulationErrors} from '@conciv/errors'
import {handlerContext, handlerOptions, type Connection, type Context} from './control-connection.js'

export type Server = {readonly url: string}

function socketConnection(socket: WebSocket): Connection {
  return {
    status: () => (socket.readyState === socket.OPEN ? 'open' : 'closed'),
    bufferedAmount: () => socket.bufferedAmount,
    terminate: () => socket.terminate(),
  }
}

function listen(endpoint: URL): Promise<WebSocketServer> {
  return new Promise((resolve, reject) => {
    const server = new WebSocketServer({host: endpoint.hostname, port: Number(endpoint.port)})
    server.once('listening', () => {
      server.off('error', reject)
      resolve(server)
    })
    server.once('error', reject)
  })
}

function closeAll(server: WebSocketServer, cleanups: ReadonlySet<Promise<void>>): Promise<void> {
  server.clients.forEach((socket) => socket.terminate())
  const closed = new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  return Promise.all([closed, ...cleanups]).then(() => undefined)
}

export type StartOptions = {
  readonly endpoint: URL
  readonly label: string
  readonly router: Router<Context>
  readonly close: (connection: Connection) => Effect.Effect<void>
}

export function start(options: StartOptions): Effect.Effect<Server, Error, Scope.Scope> {
  const handler = new RPCHandler(options.router, handlerOptions())
  const cleanups = new Set<Promise<void>>()
  const accept = (socket: WebSocket): void => {
    const connection = socketConnection(socket)
    socket.once('close', () => {
      const cleanup = Effect.runPromise(options.close(connection)).finally(() => cleanups.delete(cleanup))
      cleanups.add(cleanup)
    })
    void handler.upgrade(socket, {context: handlerContext(connection)})
  }
  return Effect.acquireRelease(
    Effect.tryPromise({
      try: () => listen(options.endpoint),
      catch: (cause) =>
        simulationErrors.LISTEN_FAILED({
          label: options.label,
          href: options.endpoint.href,
          ...causeFrom(cause),
        }),
    }),
    (server) =>
      Effect.tryPromise(() => closeAll(server, cleanups)).pipe(
        Effect.catch((error) => Effect.logWarning(`${options.label} did not close cleanly`, error)),
      ),
  ).pipe(
    Effect.tap((server) => Effect.sync(() => server.on('connection', accept))),
    Effect.map(() => ({url: `${options.endpoint.protocol}//${options.endpoint.host}`})),
  )
}
