import {describe, expect} from 'vitest'
import {concivStateDir} from '@conciv/home/state-dir'
import {readTrustedBrowsers} from '@conciv/home/engine-trust'
import {test} from '../utils/engine-test.js'

describe('a browser token granted to a local process', () => {
  test('the engine token grants a row carrying the label, the id it answered and the origin of the page URL alone, a browser that was never logged in is trusted by that token alone, reaches a gated call and is still refused a login code, and a granted token is no token factory: it cannot grant another, neither in the connect URL nor admitted after the socket opened, while a caller with no token at all never reaches the handler, a label or an origin that is not a page URL is refused, and no refusal leaves a row behind', async ({
    connect,
    untrusted,
    holding,
    engine,
  }) => {
    const grant = {label: 'a CI run', origin: 'http://user:pw@localhost:3001/shop?access_token=secret#cart'}
    const engineCaller = connect(engine)

    const granted = await engineCaller.auth.grantBrowser(grant)
    expect(granted).toEqual({token: expect.any(String), id: expect.any(String)})
    const row = expect.objectContaining({id: granted.id, browser: grant.label, origin: 'http://localhost:3001'})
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
})
