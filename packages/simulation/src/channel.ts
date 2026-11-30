import type {ClientContext, ClientLink} from '@orpc/client'
import {RPCLink as PortLink} from '@orpc/client/message-port'
import {RPCLink as SocketLink} from '@orpc/client/websocket'

export type Channel = {readonly link: ClientLink<ClientContext>; readonly close: () => Promise<void>}

export type Unreachable = (endpoint: string, cause: Event) => Error

function opened(endpoint: string, unreachable: Unreachable, signal: AbortSignal | undefined): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(endpoint)
    const settled = new AbortController()
    const settle = (): void => settled.abort()
    socket.addEventListener(
      'open',
      () => {
        settle()
        resolve(socket)
      },
      {signal: settled.signal},
    )
    socket.addEventListener(
      'error',
      (event) => {
        settle()
        reject(unreachable(endpoint, event))
      },
      {signal: settled.signal},
    )
    signal?.addEventListener(
      'abort',
      () => {
        settle()
        socket.close()
        reject(signal.reason)
      },
      {signal: settled.signal},
    )
  })
}

function closed(socket: WebSocket): Promise<void> {
  if (socket.readyState === WebSocket.CLOSED) return Promise.resolve()
  const done = new Promise<void>((resolve) => socket.addEventListener('close', () => resolve(), {once: true}))
  socket.close()
  return done
}

export async function openChannel(
  endpoint: string | MessagePort,
  unreachable: Unreachable,
  signal?: AbortSignal,
): Promise<Channel> {
  if (typeof endpoint !== 'string') {
    signal?.throwIfAborted()
    const link = new PortLink({port: endpoint})
    endpoint.start()
    return {link, close: async () => endpoint.close()}
  }
  const socket = await opened(endpoint, unreachable, signal)
  return {link: new SocketLink({connect: () => socket}), close: () => closed(socket)}
}
