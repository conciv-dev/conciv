import {makeBrowserEngineConnection, makeEngineRpcClient} from '@conciv/client'
import {describe, expect} from 'vitest'
import {z} from 'zod'
import {test} from '../utils/engine-test.js'

describe('untrusted socket', () => {
  test('a browser that has not logged in may call only the login procedures, an agent sees its page as one to authorize and cannot act in it, the page is gone once it closes or logs in, the browser may call everything once it logs in, and a browser holding a token from an earlier engine is asked to log in rather than told the engine is unreachable, and may call everything once it logs in with the printed code', async ({
    createEngine,
    untrusted,
    mcpAgent,
  }) => {
    const earlier = await createEngine()
    const about = {href: 'http://localhost:5173/about', title: 'About us'}
    const pricing = {href: 'http://localhost:5173/pricing', title: 'Pricing'}
    const engine = await createEngine()
    const agent = await mcpAgent(engine)
    const listedTabs = async (args: {tab?: unknown}) =>
      z
        .object({tabs: z.array(z.record(z.string(), z.unknown()))})
        .parse((await agent.callTool({name: 'list_tabs', arguments: args})).structuredContent).tabs
    const browser = untrusted(engine, about)
    const closing = untrusted(engine, pricing)

    await expect(browser.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    await expect(closing.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    const listed = await listedTabs({})
    expect(listed).toEqual([
      expect.objectContaining({href: about.href, pageTitle: about.title, state: 'unauthorized'}),
      expect.objectContaining({href: pricing.href, pageTitle: pricing.title, state: 'unauthorized'}),
    ])
    const [aboutRow] = listed
    expect(aboutRow?.authorize).toContain('6-digit code printed in the terminal running the dev server')
    expect(await listedTabs({tab: aboutRow?.tab})).toEqual([aboutRow])
    const acted = await agent.callTool({
      name: 'execute_typescript',
      arguments: {typescriptCode: 'return 1', tab: aboutRow?.tab},
    })
    expect(acted).toMatchObject({isError: true})
    expect(JSON.stringify(acted.content)).toContain(
      `ai.TAB_NOT_AUTHORIZED: tab ${String(aboutRow?.tab)} (${about.href}) is not authorized on this engine yet`,
    )

    closing.close()
    await expect.poll(() => listedTabs({})).toEqual([aboutRow])

    await expect(browser.rpc.auth.exchange({code: await engine.loginCode()})).resolves.toEqual({
      token: expect.any(String),
    })
    expect(await listedTabs({})).toEqual([])
    await expect(browser.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})
    await expect(browser.rpc.auth.issueCode()).rejects.toMatchObject({code: 'FORBIDDEN'})

    const restarted = makeBrowserEngineConnection(engine.address.apiBase, {
      tokenSource: () => Promise.resolve(earlier.address.token),
    })
    expect(await restarted.trust.requestTrust()).toBe(false)
    expect(restarted.trust.status()).toBe('revoked')
    expect(await restarted.trust.requestTrustWithCode(await engine.loginCode())).toEqual({token: expect.any(String)})
    await expect(makeEngineRpcClient(() => restarted).sessions.list({})).resolves.toMatchObject({
      sessions: expect.any(Array),
    })
    restarted.dispose()
  })
})
