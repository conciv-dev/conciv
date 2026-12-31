import {once} from 'node:events'
import {type WebSocket, WebSocketServer} from 'ws'
import {test as baseTest, describe, expect} from 'vitest'
import {createServer, type IncomingMessage} from 'node:http'
import type {AddressInfo, Socket as NetSocket} from 'node:net'
import {makeEngineConnection} from '../../src/connection/engine-connection.js'
import type {BrowserEngineConnection} from '../../src/connection/engine-connection.js'
import {defaultEngineConnectionTimings} from '../../src/connection/engine-connection-machine.js'

describe('the trust check on a socket that is slow to open', () => {
  type Upgrade = {readonly request: IncomingMessage; readonly socket: NetSocket; readonly head: Buffer}

  type StandInEngine = {
    readonly origin: string
    readonly nextUpgrade: () => Promise<Upgrade>
    readonly acceptUntilTrustAsked: (upgrade: Upgrade) => Promise<WebSocket>
  }

  const briefTimings = {
    ...defaultEngineConnectionTimings,
    openTimeoutMs: 1000,
    authTimeoutMs: 100,
    reconnectMinDelayMs: 20,
  }

  const test = baseTest.extend<{
    engine: StandInEngine
    connection: BrowserEngineConnection
  }>({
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
    connection: async ({engine}, use) => {
      const connection = makeEngineConnection(engine.origin, {timings: briefTimings})
      await use(connection)
      connection.dispose()
    },
  })

  test('holds the trust check open while the socket connects, answers it false and turns unreachable once a stuck connect is given up, and asks again on the next open', async ({
    connection,
    engine,
  }) => {
    expect(defaultEngineConnectionTimings).toMatchObject({
      openTimeoutMs: 5_000,
      authTimeoutMs: 3000,
      reconnectMinDelayMs: 250,
    })

    const asked = connection.trust.requestTrust()

    await engine.nextUpgrade()
    expect(connection.trust.status()).toBe('checking')
    expect(await Promise.race([asked, Promise.resolve('unanswered')])).toBe('unanswered')

    expect(await asked).toBe(false)
    expect(connection.trust.status()).toBe('unreachable')

    await engine.acceptUntilTrustAsked(await engine.nextUpgrade())
    expect(connection.trust.status()).toBe('unreachable')
  })
})
