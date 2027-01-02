import {once} from 'node:events'
import {test as base} from 'vitest'
import {createServer, type IncomingMessage} from 'node:http'
import type {AddressInfo, Socket as NetSocket} from 'node:net'
import {type WebSocket as ServerSocket, WebSocketServer} from 'ws'
import {type BrowserEngineConnection, makeBrowserEngineConnection} from '../../src/promise/index.js'

type Queue<A> = {readonly push: (value: A) => void; readonly next: () => Promise<A>}

function makeQueue<A>(): Queue<A> {
  const ready: {value: A}[] = []
  const waiting: PromiseWithResolvers<A>[] = []
  return {
    push: (value) => {
      const next = waiting.shift()
      if (next === undefined) ready.push({value})
      else next.resolve(value)
    },
    next: () => {
      const first = ready.shift()
      if (first !== undefined) return Promise.resolve(first.value)
      const next = Promise.withResolvers<A>()
      waiting.push(next)
      return next.promise
    },
  }
}

type Upgrade = {readonly request: IncomingMessage; readonly socket: NetSocket; readonly head: Buffer}

export type StandInEngine = {
  readonly origin: string
  readonly accept: () => void
  readonly refuse: () => void
  readonly opened: () => Promise<ServerSocket>
  readonly refused: () => Promise<number>
}

export type Panel = {
  readonly connection: BrowserEngineConnection
  readonly reachable: (next: boolean) => Promise<void>
}

export const briefTimings = {
  openTimeoutMs: 1000,
  authTimeoutMs: 100,
  callDeadlineMs: 200,
  reconnectMinDelayMs: 50,
  reconnectDelayGrowth: 2,
  reconnectMaxDelayMs: 2000,
}

export const test = base.extend<{engine: StandInEngine; panel: Panel}>({
  engine: async ({task: _task}, use) => {
    const held: {mode: 'hold' | 'accept' | 'refuse'} = {mode: 'hold'}
    const pending: Upgrade[] = []
    const sockets: NetSocket[] = []
    const opened = makeQueue<ServerSocket>()
    const refused = makeQueue<number>()
    const handshakes = new WebSocketServer({noServer: true})
    const server = createServer((request, response) => {
      if (request.method !== 'GET' || request.url !== '/health') return response.writeHead(404).end()
      response
        .writeHead(200, {'content-type': 'application/json'})
        .end(JSON.stringify({ok: true, harness: 'claude', engine: {stale: false}, id: 'engine-stand-in'}))
    })
    const drain = (): void => {
      while (held.mode !== 'hold') {
        const upgrade = pending.shift()
        if (upgrade === undefined) return
        if (held.mode === 'refuse') {
          upgrade.socket.destroy()
          refused.push(Date.now())
          continue
        }
        handshakes.handleUpgrade(upgrade.request, upgrade.socket, upgrade.head, (socket) => opened.push(socket))
      }
    }
    server.on('upgrade', (request: IncomingMessage, socket: NetSocket, head: Buffer) => {
      sockets.push(socket)
      pending.push({request, socket, head})
      drain()
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address: AddressInfo | string | null = server.address()
    if (address === null || typeof address === 'string') throw new Error('the engine stand-in has no port')
    await use({
      origin: `http://127.0.0.1:${address.port}`,
      accept: () => {
        held.mode = 'accept'
        drain()
      },
      refuse: () => {
        held.mode = 'refuse'
        drain()
      },
      opened: opened.next,
      refused: refused.next,
    })
    for (const socket of sockets) socket.destroy()
    server.closeAllConnections()
    server.close()
    await once(server, 'close')
  },
  panel: async ({engine}, use) => {
    const connection = makeBrowserEngineConnection(engine.origin, {timings: briefTimings, page: () => undefined})
    const published = makeQueue<boolean>()
    const stop = connection.subscribeReachability(published.push)
    const reachable = async (next: boolean): Promise<void> => {
      while ((await published.next()) !== next) continue
    }
    await use({connection, reachable})
    stop()
    connection.dispose()
  },
})
