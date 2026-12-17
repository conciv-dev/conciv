import {once} from 'node:events'
import {Server} from 'node:http'
import {aborted} from 'node:util'
import {serve, upgradeWebSocket, type Http2Bindings, type HttpBindings, type ServerType} from '@hono/node-server'
import {WebSocketServer} from 'ws'
import {WS_MAX_PAYLOAD_BYTES} from '@conciv/types/rpc-types'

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
  close: () => Promise<void>
}

function boundPort(server: ServerType, fallback: number): number {
  const address = server.address()
  return typeof address === 'object' && address !== null ? address.port : fallback
}

async function closeLiveSockets(wss: WebSocketServer, deadline: AbortSignal): Promise<void> {
  while (wss.clients.size > 0 && !deadline.aborted) {
    const sockets = [...wss.clients]
    sockets.forEach((socket) => socket.close(SHUTTING_DOWN_CLOSE_CODE, 'server shutting down'))
    const settled = await Promise.allSettled(sockets.map((socket) => once(socket, 'close', {signal: deadline})))
    if (settled.some((outcome) => outcome.status === 'rejected')) sockets.forEach((socket) => socket.terminate())
  }
  wss.clients.forEach((socket) => socket.terminate())
}

function closeServer(server: ServerType, wss: WebSocketServer, gracefulCloseMs: number): () => Promise<void> {
  return async () => {
    const deadline = AbortSignal.timeout(gracefulCloseMs)
    const stopped = new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
    const connections = server instanceof Server ? server : undefined
    await closeLiveSockets(wss, deadline)
    connections?.closeIdleConnections()
    await Promise.race([stopped.catch(() => {}), aborted(deadline, server)])
    connections?.closeAllConnections()
    await stopped
  }
}

export async function serveHono(options: ServeHonoOptions): Promise<ServedHono> {
  const requestedPort = options.port ?? 0
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: options.maxPayload ?? WS_MAX_PAYLOAD_BYTES,
  })
  const server = serve({
    fetch: options.fetch,
    port: requestedPort,
    hostname: '127.0.0.1',
    websocket: {server: wss},
    overrideGlobalObjects: false,
  })
  await new Promise<void>((resolve, reject) => {
    const onListening = () => {
      server.off('error', onError)
      resolve()
    }
    const onError = (error: Error) => {
      server.off('listening', onListening)
      reject(error)
    }
    server.once('listening', onListening)
    server.once('error', onError)
  })
  return {
    server,
    port: boundPort(server, requestedPort),
    close: closeServer(server, wss, options.gracefulCloseMs ?? GRACEFUL_SOCKET_CLOSE_MS),
  }
}
