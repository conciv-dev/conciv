import {once} from 'node:events'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect} from 'vitest'
import {test as it} from '@conciv/backend-test-utils'
import {z} from 'zod'
import {makeRpcClient} from '@conciv/client'
import {cli} from '../utils/cli.js'

describe('auth', () => {
  it('link prints a one-time login link, CONCIV_PORT overrides the recorded port, revoke lists and revokes, and an unknown id is a user error', async ({
    createEngine,
  }) => {
    const engine = await createEngine()

    const linked = await cli(['auth', 'link', 'http://localhost:3001/shop#tab=cart'], {cwd: engine.root})
    expect(linked.exitCode).toBe(0)
    expect(JSON.parse(linked.stdout)).toEqual({
      ok: true,
      data: {
        link: expect.stringMatching(/^http:\/\/localhost:3001\/shop#tab=cart&conciv_otp=[^&]+$/),
        expiresAt: expect.any(Number),
      },
    })

    const recordOpen = fileURLToPath(new URL('../fixtures/record-open.mjs', import.meta.url))
    const opened = Promise.withResolvers<string | null>()
    const recorder = createServer((request, response) => {
      response.end()
      opened.resolve(new URL(request.url ?? '/', 'http://recorder').searchParams.get('link'))
    })
    recorder.listen(0, '127.0.0.1')
    await once(recorder, 'listening')
    const {port} = z.object({port: z.number()}).parse(recorder.address())

    const handedOver = await cli(['auth', 'link', 'http://localhost:3001/shop', '--open'], {
      cwd: engine.root,
      env: {BROWSER: recordOpen, OPEN_RECORDER_URL: `http://127.0.0.1:${port}/`},
    })
    expect(handedOver.exitCode).toBe(0)
    const handedLink = z.object({data: z.object({link: z.string()})}).parse(JSON.parse(handedOver.stdout)).data.link
    expect(await opened.promise).toBe(handedLink)
    recorder.close()

    const unopened = await cli(['auth', 'link', 'http://localhost:3001/shop', '--open'], {
      cwd: engine.root,
      env: {BROWSER: join(engine.root, 'no-such-browser')},
    })
    expect(unopened.exitCode).toBe(1)
    expect(JSON.parse(unopened.stdout)).toMatchObject({
      ok: true,
      data: {link: expect.stringContaining('conciv_otp=')},
    })
    expect(unopened.stderr).toContain('could not open the link')

    await engine.write('stale/.conciv/server.json', JSON.stringify({port: 1, token: 'a-stale-engine-token'}))
    const overriding = await cli(['auth', 'link', 'http://localhost:3001/shop'], {
      cwd: join(engine.root, 'stale'),
      engine,
    })
    expect(overriding.exitCode).toBe(0)
    expect(JSON.parse(overriding.stdout)).toEqual({
      ok: true,
      data: {link: expect.stringContaining('conciv_otp='), expiresAt: expect.any(Number)},
    })

    const withoutState = await cli(['auth', 'link', 'http://localhost:3001/shop'], {cwd: tmpdir(), engine})
    expect(withoutState.exitCode).toBe(0)
    expect(JSON.parse(withoutState.stdout)).toEqual({
      ok: true,
      data: {link: expect.stringContaining('conciv_otp='), expiresAt: expect.any(Number)},
    })

    const revokeWithoutState = await cli(['auth', 'revoke'], {cwd: tmpdir(), engine})
    expect(revokeWithoutState.exitCode).toBe(1)
    expect(JSON.parse(revokeWithoutState.stdout)).toEqual({
      ok: false,
      error: {
        kind: 'user',
        message: 'no conciv engine state found here or in any parent directory',
        hint: 'run this inside a project that has run the conciv dev server (it writes .conciv/server.json)',
      },
    })

    const withoutToken = await cli(['auth', 'link', 'http://localhost:3001/shop'], {
      cwd: tmpdir(),
      env: {CONCIV_PORT: new URL(engine.address.apiBase).port},
    })
    expect(withoutToken.exitCode).toBe(1)
    expect(JSON.parse(withoutToken.stdout)).toEqual({
      ok: false,
      error: {
        kind: 'user',
        message: 'the conciv engine state holds no engine token',
        hint: 'restart the conciv dev server so it rewrites .conciv/server.json',
      },
    })

    const badPort = await cli(['auth', 'link', 'http://localhost:3001/shop'], {
      cwd: engine.root,
      env: {CONCIV_PORT: '65536'},
    })
    expect(badPort.exitCode).toBe(1)
    expect(JSON.parse(badPort.stdout)).toEqual({
      ok: false,
      error: {
        kind: 'user',
        message: 'CONCIV_PORT is not a port number: "65536"',
        hint: 'Unset it, or set it to the port the conciv engine listens on, a whole number from 1 to 65535.',
      },
    })

    const client = makeRpcClient(engine.address.apiBase)
    const exchanged = z.object({token: z.string()}).parse(await client.auth.exchange({code: await engine.loginCode()}))
    expect(await client.auth.exchange({code: await engine.loginCode()})).toEqual({
      type: 'trusted',
      token: expect.any(String),
    })
    await expect(
      makeRpcClient(engine.address.apiBase, {token: exchanged.token}).auth.issueCode(),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })

    const listed = await cli(['auth', 'revoke'], {cwd: engine.root})
    const trusted = z
      .object({data: z.object({trusted: z.array(z.object({id: z.string()}))})})
      .parse(JSON.parse(listed.stdout)).data.trusted
    expect(trusted).toHaveLength(2)
    const [first, second] = trusted.map((browser) => browser.id)

    const one = await cli(['auth', 'revoke', `${first}`], {cwd: engine.root})
    expect(JSON.parse(one.stdout)).toEqual({
      ok: true,
      data: {revoked: [expect.objectContaining({id: first})], trusted: [expect.objectContaining({id: second})]},
    })

    const unknown = await cli(['auth', 'revoke', 'browser-404'], {cwd: engine.root})
    expect(unknown.exitCode).toBe(1)
    expect(JSON.parse(unknown.stdout)).toEqual({
      ok: false,
      error: {
        kind: 'user',
        message: 'no trusted browser has the id "browser-404"',
        hint: 'run `conciv auth revoke` without an id to list the trusted browsers',
      },
    })

    const all = await cli(['auth', 'revoke', '--all'], {cwd: engine.root})
    expect(JSON.parse(all.stdout)).toEqual({
      ok: true,
      data: {revoked: [expect.objectContaining({id: second})], trusted: []},
    })
  })

  it('outside a project that ran the engine, link says no engine state was found', async () => {
    const linked = await cli(['auth', 'link', 'http://localhost:3001/'], {cwd: tmpdir()})

    expect(linked.exitCode).toBe(1)
    expect(JSON.parse(linked.stdout)).toEqual({
      ok: false,
      error: {
        kind: 'user',
        message: 'no conciv engine state found here or in any parent directory',
        hint: 'run this inside a project that has run the conciv dev server (it writes .conciv/server.json)',
      },
    })
  })
})
