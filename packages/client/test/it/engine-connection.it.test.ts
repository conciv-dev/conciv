import {it} from '@effect/vitest'
import {Effect} from 'effect'
import {Socket} from 'effect/socket'
import {TestClock} from 'effect/testing'
import {once} from 'node:events'
import {createServer, type IncomingMessage} from 'node:http'
import type {AddressInfo, Socket as NetSocket} from 'node:net'
import {describe, expect} from 'vitest'
import {WebSocketServer, type WebSocket} from 'ws'
import {makeEngineConnection} from '../../src/connection/engine-connection.js'
import {defaultEngineConnectionTimings} from '../../src/connection/engine-connection-machine.js'

describe('the trust check on a socket that is slow to open', () => {
  type Upgrade = {readonly request: IncomingMessage; readonly socket: NetSocket; readonly head: Buffer}

  const engineThatNeverAnswers = Effect.acquireRelease(
    Effect.promise(async () => {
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
      return {origin: `http://127.0.0.1:${address.port}`, nextUpgrade, acceptUntilTrustAsked, server, sockets}
    }),
    ({server, sockets}) =>
      Effect.promise(async () => {
        for (const socket of sockets) socket.destroy()
        server.closeAllConnections()
        server.close()
        await once(server, 'close')
      }),
  )

  it.effect(
    'waits as checking while the socket connects, turns unreachable when a stuck connect is given up after 5 s and tries again, and asks again on the next open',
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          const engine = yield* engineThatNeverAnswers
          const connection = yield* makeEngineConnection(engine.origin, {timings: defaultEngineConnectionTimings}).pipe(
            Effect.provide(Socket.layerWebSocketConstructorGlobal),
          )
          const asked = connection.trust.requestTrust()

          yield* Effect.promise(engine.nextUpgrade)
          yield* TestClock.adjust(defaultEngineConnectionTimings.authTimeoutMs + 1)
          expect(connection.trust.status()).toBe('checking')

          yield* TestClock.adjust(5_000 - defaultEngineConnectionTimings.authTimeoutMs)
          expect(yield* Effect.promise(() => asked)).toBe(false)
          expect(connection.trust.status()).toBe('unreachable')

          yield* TestClock.adjust(defaultEngineConnectionTimings.reconnectMinDelayMs)
          yield* Effect.promise(() => engine.nextUpgrade().then(engine.acceptUntilTrustAsked))
          expect(connection.trust.status()).toBe('unreachable')
        }),
      ),
  )
})
