import {once} from 'node:events'
import {createServer} from 'node:http'
import type {Duplex} from 'node:stream'
import {createRoot, onCleanup} from 'solid-js'
import {describe, expect, it, vi} from 'vitest'
import {type WebSocket, WebSocketServer} from 'ws'
import {defaultEngineConnectionTimings, makeBrowserEngineConnection, makeEngineRpcClient} from '../../src/index.js'

describe('the trust check on a socket that is slow to open', () => {
  it('survives leaving the route that bound it, recovers from a slow upgrade and a dropped socket, then cancels calls and never reconnects after widget disposal', async () => {
    const requests: (string | undefined)[] = []
    const server = createServer((request, response) => {
      requests.push(request.url)
      response.end(JSON.stringify({ok: true}))
    })
    const upgrades = new WebSocketServer({noServer: true})
    const sockets: Duplex[] = []
    const first = Promise.withResolvers<void>()
    const askedAgain = Promise.withResolvers<WebSocket>()
    const reconnected = Promise.withResolvers<WebSocket>()
    server.on('upgrade', (request, socket, head) => {
      sockets.push(socket)
      if (sockets.length === 1) return first.resolve()
      const trust = sockets.length === 2 ? askedAgain : reconnected
      upgrades.handleUpgrade(request, socket, head, (ws) => {
        ws.on('message', (data) => {
          if (data.toString().includes('"/auth/trust"')) trust.resolve(ws)
        })
      })
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('the engine server has no port')
    const {authTimeoutMs, openTimeoutMs, reconnectMinDelayMs, reconnectMaxDelayMs, idleTimeoutMs} =
      defaultEngineConnectionTimings
    const apiBase = `http://127.0.0.1:${address.port}`
    let tokenRequests = 0
    const tokenSource = async () => {
      tokenRequests += 1
      return ''
    }
    vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']})
    const {connection, leaveRoute, unmount} = createRoot((disposeWidget) => {
      const route = createRoot((disposeRoute) => ({
        connection: makeBrowserEngineConnection(apiBase, {tokenSource}),
        leaveRoute: disposeRoute,
      }))
      onCleanup(route.connection.dispose)
      return {...route, unmount: disposeWidget}
    })
    try {
      const asked = connection.trust.requestTrust()
      leaveRoute()
      expect(connection.trust.status()).toBe('checking')
      await vi.advanceTimersByTimeAsync(1)
      await first.promise
      await vi.advanceTimersByTimeAsync(authTimeoutMs + 1)
      expect(connection.trust.status()).toBe('checking')

      await vi.advanceTimersByTimeAsync(openTimeoutMs - authTimeoutMs)
      expect(await asked).toBe(false)
      expect(connection.trust.status()).toBe('unreachable')

      await vi.advanceTimersByTimeAsync(reconnectMinDelayMs + 1)
      const connected = await askedAgain.promise
      expect(connection.trust.status()).toBe('unreachable')
      const interrupted = connection.trust.requestTrust()
      connected.terminate()
      expect(await interrupted).toBe(false)

      await vi.advanceTimersByTimeAsync(reconnectMaxDelayMs)
      const socket = await reconnected.promise
      expect(sockets).toHaveLength(3)
      expect(requests).toEqual(['/health', '/health'])
      expect(tokenRequests).toBe(3)
      const closed = once(socket, 'close')
      const rpc = makeEngineRpcClient(() => connection)
      const reading = rpc.event.subscribe()
      await once(socket, 'message')
      const listing = rpc.tabs.list({})
      await once(socket, 'message')
      const checking = connection.trust.requestTrust()
      const stopped = expect(reading).rejects.toMatchObject({code: 'client.ENGINE_UNREACHABLE'})
      const cancelled = expect(listing).rejects.toMatchObject({code: 'client.ENGINE_UNREACHABLE'})
      unmount()
      await Promise.all([stopped, cancelled])
      expect(await checking).toBe(false)
      expect(await closed).toMatchObject([1000, expect.anything()])
      connection.reset()
      await expect(rpc.tabs.list({})).rejects.toMatchObject({code: 'client.ENGINE_UNREACHABLE'})

      const reopening = makeBrowserEngineConnection(apiBase, {tokenSource})
      const pending = reopening.trust.requestTrust()
      await vi.advanceTimersByTimeAsync(0)
      reopening.dispose()
      expect(await pending).toBe(false)
      await vi.advanceTimersByTimeAsync(idleTimeoutMs + openTimeoutMs + reconnectMaxDelayMs)
      expect(tokenRequests).toBe(3)
      expect(requests).toEqual(['/health', '/health'])
      expect(sockets).toHaveLength(3)
    } finally {
      unmount()
      vi.useRealTimers()
      for (const socket of sockets) socket.destroy()
      upgrades.close()
      server.closeAllConnections()
      server.close()
      await once(server, 'close')
    }
  })
})
