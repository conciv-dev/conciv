import {describe, expect} from 'vitest'
import {test as it} from '@conciv/backend-test-utils'
import {z} from 'zod'
import {makeRpcClient} from '@conciv/client'
import {cli} from '../utils/cli.js'

describe('auth', () => {
  it("link prints a one-time login link marked as an agent's, the same live code for a hash route kept as the route, revoke lists each browser with who signed it in and revokes, and an unknown id is a user error", async ({
    createEngine,
  }) => {
    const engine = await createEngine()

    const linked = await cli(['auth', 'link', 'http://localhost:3001/shop#tab=cart'], {cwd: engine.root})
    expect(linked.exitCode).toBe(0)
    expect(JSON.parse(linked.stdout)).toEqual({
      ok: true,
      data: {
        link: expect.stringMatching(/^http:\/\/localhost:3001\/shop#tab=cart&conciv_otp=\d{6}&conciv_opener=agent$/),
        expiresAt: expect.any(Number),
      },
    })
    const routed = await cli(['auth', 'link', 'http://localhost:3001/#/orders?status=open'], {cwd: engine.root})
    const code = /conciv_otp=(\d{6})&conciv_opener=agent$/.exec(
      z.object({data: z.object({link: z.string()})}).parse(JSON.parse(linked.stdout)).data.link,
    )?.[1]
    expect(JSON.parse(routed.stdout)).toEqual({
      ok: true,
      data: {
        link: `http://localhost:3001/#/orders?status=open&conciv_otp=${code}&conciv_opener=agent`,
        expiresAt: expect.any(Number),
      },
    })

    const client = makeRpcClient(engine.address.apiBase)
    const exchanged = z
      .object({token: z.string()})
      .parse(await client.auth.exchange({code: await engine.loginCode(), opener: 'agent'}))
    expect(await client.auth.exchange({code: await engine.loginCode(), opener: 'user'})).toEqual({
      token: expect.any(String),
    })
    await expect(
      makeRpcClient(engine.address.apiBase, {token: exchanged.token}).auth.issueCode(),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })

    const listed = await cli(['auth', 'revoke'], {cwd: engine.root})
    const trusted = z
      .object({data: z.object({trusted: z.array(z.object({id: z.string(), opener: z.string()}))})})
      .parse(JSON.parse(listed.stdout)).data.trusted
    expect(trusted.map((browser) => browser.opener)).toEqual(['agent', 'user'])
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
