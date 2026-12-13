import {describe, expect} from 'vitest'
import {z} from 'zod'
import {magicLinkUrl} from '@conciv/protocol/magic-link'
import {test} from '../utils/engine-test.js'

describe('untrusted socket', () => {
  test("a browser that has not logged in may call only the login procedures, a hub agent sees its page as one to authorize with a link carrying the live code, an agent inside the widget gets no code, the agent cannot act in the page, the page is gone once it closes or logs in, and the browser may call everything once it logs in, and with no page open a hub agent gets a sign-in link to the dev server's page, or the command that prints one, a signed-in browser that calls as a hub gets no code, a page that claims an unknown origin gets no link", async ({
    createEngine,
    untrusted,
    mcpAgent,
    engineAt,
  }) => {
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
    const code = await engine.loginCode()
    expect(aboutRow?.authorize).toContain(
      `open this link in a new browser tab, which signs this page in too, then call list_tabs again: ${magicLinkUrl(about.href, code)}`,
    )
    expect(await listedTabs({tab: aboutRow?.tab})).toEqual([aboutRow])
    const acted = await agent.callTool({
      name: 'execute_typescript',
      arguments: {typescriptCode: 'return 1', tab: aboutRow?.tab},
    })
    expect(acted).toMatchObject({isError: true})
    expect(JSON.stringify(acted.content)).toContain(
      `ai.TAB_NOT_AUTHORIZED: tab ${String(aboutRow?.tab)} (${about.href}) is not authorized on this engine yet`,
    )
    expect(JSON.stringify(acted.content)).toContain(magicLinkUrl(about.href, code))
    const inside = await mcpAgent(engine, {})
    const insideRows = z
      .object({tabs: z.array(z.record(z.string(), z.unknown()))})
      .parse((await inside.callTool({name: 'list_tabs', arguments: {}})).structuredContent).tabs
    expect(insideRows[0]?.authorize).toContain('6-digit code printed in the terminal running the dev server')
    expect(JSON.stringify(insideRows)).not.toContain('conciv_otp')
    const claimed = untrusted(engine, {href: 'https://evil.example/orders', title: 'Orders'})
    await expect(claimed.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    const claimedRows = await listedTabs({})
    expect(claimedRows.find((row) => row.href === 'https://evil.example/orders')?.authorize).toContain(
      '6-digit code printed in the terminal running the dev server',
    )
    expect(JSON.stringify(claimedRows)).not.toContain('evil.example/orders#conciv_otp')
    claimed.close()
    await expect.poll(() => listedTabs({})).toEqual(listed)

    closing.close()
    await expect.poll(() => listedTabs({})).toEqual([aboutRow])

    await browser.rpc.auth.requestCode({reissue: true})
    const renewed = await engine.loginCode()
    expect(renewed).not.toBe(code)
    expect((await listedTabs({tab: aboutRow?.tab}))[0]?.authorize).toContain(magicLinkUrl(about.href, renewed))

    expect(await browser.rpc.auth.exchange({code})).toEqual({refused: 'mismatch'})
    const {token: browserToken} = z.object({token: z.string()}).parse(await browser.rpc.auth.exchange({code: renewed}))
    expect(await listedTabs({})).toEqual([])
    const another = untrusted(engine, {href: 'http://localhost:5173/contact', title: 'Contact'})
    await expect(another.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    const asBrowser = await mcpAgent({...engine, address: {...engine.address, token: browserToken}})
    const browserListing = (await asBrowser.callTool({name: 'list_tabs', arguments: {}})).structuredContent
    expect(JSON.stringify(browserListing)).toContain('6-digit code printed in the terminal running the dev server')
    expect(JSON.stringify(browserListing)).not.toContain('conciv_otp')
    another.close()
    await expect.poll(() => listedTabs({})).toEqual([])
    expect((await agent.callTool({name: 'list_tabs', arguments: {}})).structuredContent).toEqual({
      tabs: [],
      signIn: {command: 'conciv auth link <page URL>'},
    })
    const paged = await engineAt('http://localhost:5173/')
    const pagedAgent = await mcpAgent(paged)
    const pagedListing = (await pagedAgent.callTool({name: 'list_tabs', arguments: {}})).structuredContent
    expect(pagedListing).toEqual({
      tabs: [],
      signIn: {link: `http://localhost:5173/#conciv_otp=${await paged.loginCode()}`, expiresAt: expect.any(Number)},
    })
    await expect(browser.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})
    await expect(browser.rpc.auth.issueCode()).rejects.toMatchObject({code: 'FORBIDDEN'})
  })
})
