import {z} from 'zod'
import {Effect} from 'effect'
import {once} from 'node:events'
import {describe, expect} from 'vitest'
import {text} from 'node:stream/consumers'
import {test} from '../utils/engine-test.js'
import {Plugin} from '@conciv/backend-plugin-api/effect'
import {request as httpRequest, IncomingMessage} from 'node:http'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'

describe('http surface', () => {
  test('health answers, an untokened route is refused, a foreign origin or a Host that is not loopback is refused, and every reply carries the version', async ({
    createEngine,
  }) => {
    const engine = await createEngine({}, {harnesses: [{id: 'reviewer'}]})
    await engine.version('9.9.9')
    const origin = new URL(engine.address.apiBase).origin

    const health = await fetch(`${origin}/health`)
    expect(health.status).toBe(200)
    expect(health.headers.get('x-conciv-version')).toBe('9.9.9')
    expect(await health.json()).toMatchObject({
      ok: true,
      harness: 'reviewer',
      id: expect.stringMatching(/^eng_[0-9A-Za-z]{26}$/),
    })

    const untokened = await fetch(`${origin}/api/mcp`, {method: 'POST'})
    expect(untokened.status).toBe(401)
    expect(untokened.headers.get('x-conciv-version')).toBe('9.9.9')
    expect(await untokened.json()).toEqual({message: 'unauthorized'})

    const foreign = await fetch(`${origin}/health`, {headers: {origin: 'https://evil.example.com'}})
    expect(foreign.status).toBe(403)
    expect(foreign.headers.get('x-conciv-version')).toBe('9.9.9')
    expect(await foreign.text()).toBe('forbidden origin')

    const rpc = new URL(`${engine.address.apiBase}/rpc/plugin/experimental`)
    rpc.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, engine.address.token)
    const unknownPlugin = await fetch(rpc, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({json: {id: 'no-such-plugin'}}),
    })
    expect(unknownPlugin.status).toBe(404)
    expect(await unknownPlugin.json()).toMatchObject({json: {code: 'PLUGIN_NOT_FOUND'}})

    for (const path of ['/health', '/preambles', '/api/mcp']) {
      const rebound = httpRequest({
        hostname: '127.0.0.1',
        port: new URL(origin).port,
        path,
        method: 'POST',
        setHost: false,
        headers: {host: `evil.example.com:${new URL(origin).port}`},
      })
      rebound.end()
      const [response] = await once(rebound, 'response')
      const reply = z.instanceof(IncomingMessage).parse(response)
      expect({status: reply.statusCode, body: await text(reply)}).toEqual({status: 403, body: 'forbidden host'})
    }
  })

  test('a bundler reads plugin preambles in enforce order without signing in', async ({createEngine}) => {
    const preamble = (id: string, enforce: 'pre' | 'post') =>
      Plugin.define({
        id,
        effect: (ctx) =>
          ctx.bundler.transform((editor) =>
            editor.add({load: (key) => Effect.succeed(key === Plugin.PREAMBLE ? `import "${id}"` : null)}, {enforce}),
          ),
      })
    const engine = await createEngine({}, {plugins: [preamble('last', 'post'), preamble('first', 'pre')]})
    const response = await fetch(new URL('/preambles', engine.address.apiBase))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([
      {plugin: 'first', source: 'import "first"'},
      {plugin: 'last', source: 'import "last"'},
    ])
  })
})
