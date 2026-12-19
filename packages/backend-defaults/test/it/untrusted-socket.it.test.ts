import {describe, expect} from 'vitest'
import {z} from 'zod'
import {test} from '../utils/engine-test.js'
import {BrowserTabId} from '@conciv/types/chat-types'

describe('untrusted socket', () => {
  test("a browser that has not logged in may call only the login procedures, whether it arrives with no token or holding an earlier engine's one, which leaves it untrusted rather than unreachable, an agent sees its page as one to authorize, with no id to act on it by, signing in turns that page into a shown page listed with its tab id, href, title and state and no session while the page of a browser that has not signed in stays one to authorize, a printed code trusts a browser holding a stale token the same way, and every page is gone once its socket closes", async ({
    createEngine,
    untrusted,
    holding,
    mcpAgent,
  }) => {
    const about = {
      id: BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000001'),
      url: 'http://localhost:5173/about',
      title: 'About us',
      focused: true,
      visible: true,
    }
    const pricing = {
      id: BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000002'),
      url: 'http://localhost:5173/pricing',
      title: 'Pricing',
      focused: false,
      visible: true,
    }
    const earlier = await createEngine()
    const engine = await createEngine()
    const agent = await mcpAgent(engine)
    const listedTabs = async (args: Record<string, unknown>) =>
      z
        .object({tabs: z.array(z.record(z.string(), z.unknown()))})
        .parse((await agent.callTool({name: 'list_tabs', arguments: args})).structuredContent).tabs
    const browser = untrusted(engine, about)
    const closing = untrusted(engine, pricing)
    const stale = holding(engine, earlier.address.token)

    await expect(browser.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    await expect(closing.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    await expect(stale.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    expect(await stale.trust.requestTrust()).toBe(false)
    expect(stale.trust.status()).toBe('untrusted')
    const listed = await listedTabs({})
    expect(listed).toEqual([
      expect.objectContaining({href: about.url, pageTitle: about.title, state: 'unauthorized'}),
      expect.objectContaining({href: pricing.url, pageTitle: pricing.title, state: 'unauthorized'}),
    ])
    const [aboutRow] = listed
    expect(aboutRow?.authorize).toContain('6-digit code printed in the terminal running the dev server')
    expect(aboutRow).not.toHaveProperty('tab')
    expect(aboutRow).not.toHaveProperty('session')

    const signedIn = await engine.event('tab.opened', {data: {tabId: about.id}})
    await expect(browser.rpc.auth.exchange({code: await engine.loginCode()})).resolves.toEqual({
      type: 'trusted',
      token: expect.any(String),
    })
    await expect(browser.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})
    await expect(browser.rpc.auth.issueCode()).rejects.toMatchObject({code: 'FORBIDDEN'})
    await signedIn.arrived

    await expect(stale.trust.requestTrustWithCode(await engine.loginCode())).resolves.toEqual({
      type: 'trusted',
      token: expect.any(String),
    })
    expect(stale.trust.status()).toBe('trusted')

    expect(await listedTabs({})).toEqual([
      expect.objectContaining({href: about.url, pageTitle: about.title, state: 'visible'}),
      expect.objectContaining({href: pricing.url, pageTitle: pricing.title, state: 'unauthorized'}),
    ])
    const [pageRow] = await listedTabs({})
    expect(pageRow).toMatchObject({tab: about.id})
    expect(pageRow).not.toHaveProperty('session')
    expect(pageRow).not.toHaveProperty('sessionTitle')

    const left = await engine.event('tab.closed', {data: {tabId: about.id}})
    browser.close()
    await left.arrived
    expect(await listedTabs({})).toEqual([
      expect.objectContaining({href: pricing.url, pageTitle: pricing.title, state: 'unauthorized'}),
    ])

    const signedInToo = await engine.event('tab.opened', {data: {tabId: pricing.id}})
    await expect(closing.rpc.auth.exchange({code: await engine.loginCode()})).resolves.toMatchObject({
      type: 'trusted',
    })
    await signedInToo.arrived
    const lastLeft = await engine.event('tab.closed', {data: {tabId: pricing.id}})
    closing.close()
    await lastLeft.arrived
    expect(await listedTabs({})).toEqual([])
  })
})
