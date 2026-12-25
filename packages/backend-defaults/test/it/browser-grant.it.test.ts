import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {describe, expect} from 'vitest'
import {z} from 'zod'
import {concivStateDir} from '@conciv/home/state-dir'
import {TRUSTED_BROWSERS_FILE, readTrustedBrowsers} from '@conciv/home/engine-trust'
import {GRANT_TTL_DEFAULT_MS} from '@conciv/protocol/schema/browser-grant'
import {test} from '../utils/engine-test.js'

describe('a browser token granted to a local process', () => {
  test('the engine token grants a row carrying the label, the id it answered, the origin of the page URL alone and an expiry no further off than the default lifetime, a browser that was never logged in is trusted by that token alone, reaches a gated call and is still refused a login code, and a granted token is no token factory: it cannot grant another, neither in the connect URL nor admitted after the socket opened, while a caller with no token at all never reaches the handler, a label or an origin that is not a page URL is refused, and no refusal leaves a row behind', async ({
    connect,
    untrusted,
    holding,
    engine,
  }) => {
    const grant = {label: 'a CI run', origin: 'http://user:pw@localhost:3001/shop?access_token=secret#cart'}
    const engineCaller = connect(engine)

    const granted = await engineCaller.auth.grantBrowser(grant)
    expect(granted).toEqual({token: expect.any(String), id: expect.any(String), expiresAt: expect.any(Number)})
    expect(granted.expiresAt).toBeGreaterThan(Date.now())
    expect(granted.expiresAt).toBeLessThanOrEqual(Date.now() + GRANT_TTL_DEFAULT_MS)
    const row = expect.objectContaining({
      id: granted.id,
      browser: grant.label,
      origin: 'http://localhost:3001',
      expiresAt: granted.expiresAt,
    })
    expect(await readTrustedBrowsers(concivStateDir(engine.root))).toEqual([row])

    await expect(untrusted(engine).rpc.auth.grantBrowser(grant)).rejects.toMatchObject({code: 'UNAUTHORIZED'})
    await expect(holding(engine, granted.token).rpc.auth.grantBrowser(grant)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })

    const fresh = untrusted(engine)
    await expect(fresh.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    expect(await fresh.rpc.auth.trust({token: granted.token})).toEqual({trusted: true})
    await expect(fresh.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})
    await expect(fresh.rpc.auth.issueCode()).rejects.toMatchObject({code: 'FORBIDDEN'})
    await expect(fresh.rpc.auth.grantBrowser(grant)).rejects.toMatchObject({code: 'FORBIDDEN'})

    await expect(engineCaller.auth.grantBrowser({...grant, label: ''})).rejects.toMatchObject({code: 'BAD_REQUEST'})
    await expect(engineCaller.auth.grantBrowser({...grant, origin: 'nowhere'})).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    })

    expect(await readTrustedBrowsers(concivStateDir(engine.root))).toEqual([row])
  })

  test('a grant lives only as long as its lifetime: inside it a browser holding nothing else reaches a gated call, and once it has passed the socket that held it is closed as unauthorized, the next connection offering that token is refused, and the row no longer counts as trusted', async ({
    connect,
    untrusted,
    holding,
    engine,
  }) => {
    const grant = {label: 'a CI job', origin: 'http://localhost:3001/', ttlMs: 1_000}
    const granted = await connect(engine).auth.grantBrowser(grant)
    expect(granted.expiresAt).toBeGreaterThan(Date.now())

    const job = holding(engine, granted.token)
    await expect(job.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})

    await expect
      .poll(() =>
        job.rpc.sessions.list({}).then(
          () => 'answered',
          (error) => z.object({code: z.string()}).safeParse(error).data?.code ?? 'refused',
        ),
      )
      .toBe('UNAUTHORIZED')
    job.close()

    expect(await untrusted(engine).rpc.auth.trust({token: granted.token})).toEqual({trusted: false})
    expect(await readTrustedBrowsers(concivStateDir(engine.root))).toEqual([])
  })

  test('a trust store that cannot be read untrusts nobody: the engine says the read failed, keeps the browsers it last read so a live socket stays open and its token is still trusted, answers a grant it cannot write as a failure of its own instead of dying, and revokes only on the next reading that succeeds, which closes the socket it held', async ({
    connect,
    untrusted,
    holding,
    engine,
  }) => {
    const grant = {label: 'a CI run', origin: 'http://localhost:3001/'}
    const engineCaller = connect(engine)
    const granted = await engineCaller.auth.grantBrowser(grant)
    const job = holding(engine, granted.token)
    await expect(job.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})

    const trustFile = join(concivStateDir(engine.root), TRUSTED_BROWSERS_FILE)
    const trustChanged = await engineCaller.logs.tail({where: 'message == "login.trust-changed"'})
    const unreadable = trustChanged.next()
    await writeFile(trustFile, 'not json')
    expect((await unreadable).value).toEqual(
      expect.objectContaining({
        level: 'error',
        error: expect.stringContaining('the trusted browsers file could not be read'),
      }),
    )
    await trustChanged.return()

    expect(await untrusted(engine).rpc.auth.trust({token: granted.token})).toEqual({trusted: true})
    await expect(job.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})
    await expect(engineCaller.auth.grantBrowser(grant)).rejects.toMatchObject({code: 'INTERNAL_SERVER_ERROR'})

    await writeFile(trustFile, '{"browsers": []}\n')
    await expect
      .poll(() =>
        job.rpc.sessions.list({}).then(
          () => 'answered',
          (error) => z.object({code: z.string()}).safeParse(error).data?.code ?? 'refused',
        ),
      )
      .toBe('UNAUTHORIZED')
    job.close()
    expect(await untrusted(engine).rpc.auth.trust({token: granted.token})).toEqual({trusted: false})
  })
})
