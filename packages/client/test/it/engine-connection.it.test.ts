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
      const server = createServer()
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
        server.close()
        await once(server, 'close')
      }),
  )

  it.effect(
    'waits as checking while the socket connects, gives up a stuck connect after 5 s and tries again, turns unreachable only when an open socket gets no answer, and asks again on the next open',
    () =>
      Effect.scoped(
        Effect.gen(function* () {
          const engine = yield* engineThatNeverAnswers
          const connection = yield* makeEngineConnection(engine.origin, defaultEngineConnectionTimings).pipe(
            Effect.provide(Socket.layerWebSocketConstructorGlobal),
          )
          const asked = connection.trust.requestTrust()

          yield* Effect.promise(engine.nextUpgrade)
          yield* TestClock.adjust(defaultEngineConnectionTimings.authTimeoutMs + 1)
          expect(connection.trust.status()).toBe('checking')

          yield* TestClock.adjust(5_000 - defaultEngineConnectionTimings.authTimeoutMs)
          yield* TestClock.adjust(defaultEngineConnectionTimings.reconnectMinDelayMs)
          const opened = yield* Effect.promise(() => engine.nextUpgrade().then(engine.acceptUntilTrustAsked))
          expect(connection.trust.status()).toBe('checking')

          yield* TestClock.adjust(defaultEngineConnectionTimings.authTimeoutMs + 1)
          expect(yield* Effect.promise(() => asked)).toBe(false)
          expect(connection.trust.status()).toBe('unreachable')

          const dropped = Promise.withResolvers<void>()
          const unsubscribe = connection.subscribeReachability((reachable) => {
            if (!reachable) dropped.resolve()
          })
          opened.terminate()
          yield* Effect.promise(() => dropped.promise)
          unsubscribe()
          yield* TestClock.adjust(defaultEngineConnectionTimings.reconnectMaxDelayMs)
          yield* Effect.promise(() => engine.nextUpgrade().then(engine.acceptUntilTrustAsked))
          expect(connection.trust.status()).toBe('unreachable')
        }),
      ),
  )
})
