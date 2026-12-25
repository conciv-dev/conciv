import {networkInterfaces} from 'node:os'
import {Effect, Exit, Scope} from 'effect'
import {describe, expect, it} from 'vitest'
import {serveHono} from '../../src/index.js'

describe('the served engine', () => {
  it('listens on loopback, answers there, and is unreachable on every routable address of this machine', async () => {
    const unreachableMs = 2_000
    const scope = Effect.runSync(Scope.make())
    const served = await Effect.runPromise(serveHono({fetch: () => new Response('ok')}).pipe(Scope.provide(scope)))
    const routable = Object.values(networkInterfaces())
      .flatMap((entries) => entries ?? [])
      .filter((entry) => !entry.internal && entry.family === 'IPv4')
      .map((entry) => entry.address)

    expect(served.server.address()).toMatchObject({address: '127.0.0.1', family: 'IPv4'})
    expect(await (await fetch(`http://127.0.0.1:${served.port}/`)).text()).toBe('ok')
    for (const address of routable)
      await expect(
        fetch(`http://${address}:${served.port}/`, {signal: AbortSignal.timeout(unreachableMs)}),
      ).rejects.toThrow()

    await Effect.runPromise(Scope.close(scope, Exit.void))
  })
})
