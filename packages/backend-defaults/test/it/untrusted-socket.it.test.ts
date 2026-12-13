import {describe, expect} from 'vitest'
import {z} from 'zod'
import {test} from '../utils/engine-test.js'

describe('untrusted socket', () => {
  test('a browser that has not logged in may call only the login procedures, an agent sees its page under the browser tab id it sent as one to authorize and cannot act in it, the page is gone once it closes or logs in, the browser may call everything once it logs in, and its tab is listed under the same id, signed in; a reload that has not logged in yet is listed once, as the open tab while it is open and then as the page to authorize, and is told to authorize, not that the tab closed', async ({
    createEngine,
    untrusted,
    mcpAgent,
  }) => {
    const about = {
      href: 'http://localhost:5173/about',
      title: 'About us',
      tab: `tab_${crypto.randomUUID()}`,
    }
    const pricing = {
      href: 'http://localhost:5173/pricing',
      title: 'Pricing',
      tab: `tab_${crypto.randomUUID()}`,
    }
    const engine = await createEngine()
    const agent = await mcpAgent(engine)
    const listedTabs = async (args: {tab?: unknown; closed?: boolean}) =>
      z
        .object({tabs: z.array(z.record(z.string(), z.unknown()))})
        .parse((await agent.callTool({name: 'list_tabs', arguments: args})).structuredContent).tabs
    const browser = untrusted(engine, about)
    const closing = untrusted(engine, pricing)

    await expect(browser.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    await expect(closing.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    const listed = await listedTabs({})
    expect(listed).toEqual([
      expect.objectContaining({tab: about.tab, href: about.href, pageTitle: about.title, state: 'unauthorized'}),
      expect.objectContaining({tab: pricing.tab, href: pricing.href, pageTitle: pricing.title, state: 'unauthorized'}),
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

    const {sessionId} = await browser.rpc.sessions.create()
    const changes = (await browser.rpc.tabs.changes())[Symbol.asyncIterator]()
    await changes.next()
    const gone = new AbortController()
    const opened = browser.rpc.tabs.open(
      {
        sessionId,
        connectionId: 'widget-1',
        tab: {id: about.tab, url: about.href, title: about.title, focused: true, visible: true},
      },
      {signal: gone.signal},
    )
    await changes.next()
    await changes.return?.()
    expect(await listedTabs({})).toEqual([
      expect.objectContaining({
        tab: about.tab,
        href: about.href,
        pageTitle: about.title,
        state: 'visible',
        session: expect.objectContaining({id: sessionId}),
      }),
    ])
    const reloaded = untrusted(engine, about)
    await expect(reloaded.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    expect(await listedTabs({})).toEqual([
      expect.objectContaining({tab: about.tab, state: 'visible', session: expect.objectContaining({id: sessionId})}),
    ])
    gone.abort()
    await expect(opened).rejects.toThrow()
    expect(await listedTabs({closed: true})).toEqual([
      expect.objectContaining({tab: about.tab, href: about.href, state: 'unauthorized'}),
    ])
    const actedAfterReload = await agent.callTool({
      name: 'execute_typescript',
      arguments: {typescriptCode: 'return 1', tab: about.tab},
    })
    expect(actedAfterReload).toMatchObject({isError: true})
    expect(JSON.stringify(actedAfterReload.content)).toContain(
      `ai.TAB_NOT_AUTHORIZED: tab ${about.tab} (${about.href}) is not authorized on this engine yet`,
    )
  })
})
