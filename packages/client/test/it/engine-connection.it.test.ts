import {once} from 'node:events'
import {createServer, type IncomingMessage} from 'node:http'
import type {AddressInfo, Socket as NetSocket} from 'node:net'
import {describe, expect, test, vi} from 'vitest'
import {WebSocketServer, type WebSocket} from 'ws'
import {makeEngineConnection} from '../../src/connection/engine-connection.js'
import {defaultEngineConnectionTimings} from '../../src/connection/engine-connection-machine.js'

describe('the trust check on a socket that is slow to open', () => {
  type Upgrade = {readonly request: IncomingMessage; readonly socket: NetSocket; readonly head: Buffer}

  type Engine = {
    readonly origin: string
    readonly nextUpgrade: () => Promise<Upgrade>
    readonly acceptUntilTrustAsked: (upgrade: Upgrade) => Promise<WebSocket>
  }

  const it = test.extend<{clock: typeof vi; engine: Engine; connection: ReturnType<typeof makeEngineConnection>}>({
    clock: async ({task: _task}, use) => {
      await use(vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout', 'Date']}))
      vi.useRealTimers()
    },
    engine: async ({task: _task}, use) => {
      const waiting: PromiseWithResolvers<Upgrade>[] = []
      const arrived: Upgrade[] = []
      const sockets: NetSocket[] = []
      const upgrades = new WebSocketServer({noServer: true})
      const server = createServer((request, response) => {
        if (request.method !== 'GET' || request.url !== '/health') return response.writeHead(404).end()
        response
          .writeHead(200, {'content-type': 'application/json'})
          .end(JSON.stringify({ok: true, harness: 'claude', engine: {stale: false}, id: 'engine-stand-in'}))
      })
      server.on('upgrade', (request: IncomingMessage, socket: NetSocket, head: Buffer) => {
        sockets.push(socket)
        const upgrade = {request, socket, head}
        const next = waiting.shift()
        if (next === undefined) arrived.push(upgrade)
        else next.resolve(upgrade)
      })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const address: AddressInfo | string | null = server.address()
      if (address === null || typeof address === 'string') throw new Error('the engine server has no port')
      const nextUpgrade = (): Promise<Upgrade> => {
        const ready = arrived.shift()
        if (ready !== undefined) return Promise.resolve(ready)
        const next = Promise.withResolvers<Upgrade>()
        waiting.push(next)
        return next.promise
      }
      const acceptUntilTrustAsked = ({request, socket, head}: Upgrade): Promise<WebSocket> => {
        const asked = Promise.withResolvers<WebSocket>()
        upgrades.handleUpgrade(request, socket, head, (ws) => {
          ws.on('message', (data) => {
            if (data.toString().includes('"/auth/trust"')) asked.resolve(ws)
          })
        })
        return asked.promise
      }
      await use({origin: `http://127.0.0.1:${address.port}`, nextUpgrade, acceptUntilTrustAsked})
      for (const socket of sockets) socket.destroy()
      server.closeAllConnections()
      server.close()
      await once(server, 'close')
    },
    connection: async ({clock: _clock, engine}, use) => {
      const connection = makeEngineConnection(engine.origin, defaultEngineConnectionTimings)
      await use(connection)
      connection.dispose()
    },
  })

  it('waits as checking while the socket connects, turns unreachable when a stuck connect is given up after 5 s and tries again, and asks again on the next open', async ({
    clock,
    engine,
    connection,
  }) => {
    const asked = connection.trust.requestTrust()

    await engine.nextUpgrade()
    await clock.advanceTimersByTimeAsync(defaultEngineConnectionTimings.authTimeoutMs + 1)
    expect(connection.trust.status()).toBe('checking')

    await clock.advanceTimersByTimeAsync(5_000 - defaultEngineConnectionTimings.authTimeoutMs)
    expect(await asked).toBe(false)
    expect(connection.trust.status()).toBe('unreachable')

    await clock.advanceTimersByTimeAsync(defaultEngineConnectionTimings.reconnectMinDelayMs)
    await engine.nextUpgrade().then(engine.acceptUntilTrustAsked)
    expect(connection.trust.status()).toBe('unreachable')
  })
})
