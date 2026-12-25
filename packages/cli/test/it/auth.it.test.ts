import {readFile, stat} from 'node:fs/promises'
import {join} from 'node:path'
import {describe, expect} from 'vitest'
import {browserClient, test as it} from '@conciv/backend-test-utils'
import {z} from 'zod'
import {makeRpcClient} from '@conciv/client'
import {cli} from '../utils/cli.js'

describe('auth', () => {
  it('link prints a one-time login link, revoke lists and revokes, and an unknown id is a user error', async ({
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
      .object({data: z.object({trusted: z.array(z.object({id: z.string(), expiresAt: z.null()}))})})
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

  it('grant with --out writes the token to a file its owner alone can read and prints everything but the token, answering the lifetime --ttl asked for and the localStorage key to place the token under, keeping only the origin of the page URL in the row, a browser holding nothing else is trusted with no code and a second browser is admitted by the same token, and revoking that row closes its live socket as unauthorized and leaves the next connection untrusted', async ({
    createEngine,
  }) => {
    const engine = await createEngine()
    const origin = new URL(engine.address.apiBase).origin
    const out = join(engine.root, 'granted-token')

    const asked = Date.now()
    const granted = await cli(
      [
        'auth',
        'grant',
        'http://localhost:3001/shop?access_token=secret#cart',
        '--label',
        'a CI run',
        '--ttl',
        '2h',
        '--out',
        out,
      ],
      {cwd: engine.root},
    )
    expect(granted.exitCode).toBe(0)
    const grant = z
      .object({
        data: z.object({id: z.string().min(1), expiresAt: z.number(), storageKey: z.string(), path: z.string()}),
      })
      .parse(JSON.parse(granted.stdout)).data
    expect(grant.storageKey).toBe(`conciv:engine-token:${origin}`)
    expect(grant.path).toBe(out)
    expect(grant.expiresAt).toBeGreaterThan(asked + 90 * 60 * 1000)
    const token = await readFile(out, 'utf8')
    expect(token).toMatch(/^[\w-]{16,}$/)
    expect(granted.stdout).not.toContain(token)
    expect((await stat(out)).mode & 0o777).toBe(0o600)

    const browser = browserClient(origin, {token})
    await expect(browser.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})
    await expect(browser.rpc.auth.issueCode()).rejects.toMatchObject({code: 'FORBIDDEN'})

    const reused = browserClient(origin, {token})
    await expect(reused.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})
    reused.close()

    const revoked = await cli(['auth', 'revoke', grant.id], {cwd: engine.root})
    expect(JSON.parse(revoked.stdout)).toEqual({
      ok: true,
      data: {
        revoked: [
          expect.objectContaining({
            id: grant.id,
            browser: 'a CI run',
            origin: 'http://localhost:3001',
            expiresAt: grant.expiresAt,
          }),
        ],
        trusted: [],
      },
    })
    await expect
      .poll(() =>
        browser.rpc.sessions.list({}).then(
          () => 'answered',
          (error) => z.object({code: z.string()}).safeParse(error).data?.code ?? 'refused',
        ),
      )
      .toBe('UNAUTHORIZED')
    browser.close()

    const after = browserClient(origin, {token})
    expect(await after.trust.requestTrust()).toBe(false)
    after.close()
  })

  it('outside a project that ran the engine, link says no engine state was found', async () => {
    const linked = await cli(['auth', 'link', 'http://localhost:3001/'])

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
