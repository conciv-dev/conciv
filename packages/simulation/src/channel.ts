import type {ClientContext, ClientLink} from '@orpc/client'
import {RPCLink as PortLink} from '@orpc/client/message-port'
import {RPCLink as SocketLink} from '@orpc/client/websocket'

export type Channel = {readonly link: ClientLink<ClientContext>; readonly close: () => void}

export function openChannel(endpoint: string | MessagePort): Channel {
  if (typeof endpoint !== 'string') {
    const link = new PortLink({port: endpoint})
    endpoint.start()
    return {link, close: () => endpoint.close()}
  }
  const socket = new WebSocket(endpoint)
  return {link: new SocketLink({connect: () => socket}), close: () => socket.close()}
}
