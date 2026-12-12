import {describe, expect} from 'vitest'
import {z} from 'zod'
import {aiErrors} from '@conciv/errors'
import type {SocketPage} from '@conciv/protocol'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {test} from '../utils/engine-test.js'

describe('untrusted socket', () => {
  test("a browser that has not logged in may call only the login procedures, an agent sees its page by the widget's browser tab id as one to sign in from a link to the page that carries the engine's one live code, told to navigate its own browser's page there and to hand a user's page link to the user, and cannot act in it, the page is gone once it closes; a page signed in with a link handed to an agent is the agent's even when its browser does not say so, and keeps its tab id through sign-in, a reload and a session switch, where it shows the session its widget shows; once its page closes the tab is closed, a call into it says so, and with no page left the agent is told how to get a sign-in link", async ({
    createEngine,
    untrusted,
    mcpAgent,
  }) => {
    const loadedAt = Date.parse('2026-12-12T09:30:00.000Z')
    const aboutTab = 'tab_00000000-0000-4000-8000-00000000000a'
    const pricingTab = 'tab_00000000-0000-4000-8000-00000000000b'
    const about: SocketPage = {
      tab: aboutTab,
      href: 'http://localhost:5173/about',
      title: 'About us',
      opener: 'agent',
      loadedAt,
    }
    const pricing: SocketPage = {
      tab: pricingTab,
      href: 'http://localhost:5173/pricing',
      title: 'Pricing',
      opener: 'user',
      loadedAt,
    }
    const engine = await createEngine()
    const agent = await mcpAgent(engine)
    const listing = async (args: {tab?: unknown}) =>
      z
        .object({tabs: z.array(z.record(z.string(), z.unknown())), signIn: z.object({next: z.string()}).optional()})
        .parse((await agent.callTool({name: 'list_tabs', arguments: args})).structuredContent)
    const listedTabs = async (args: {tab?: unknown}) => (await listing(args)).tabs
    const closing = untrusted(engine, about)
    const browser = untrusted(engine, pricing)

    await expect(closing.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    await expect(browser.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    const listed = await listedTabs({})
    const lastActive = '2026-12-12T09:30:00.000Z'
    expect(listed).toEqual([
      expect.objectContaining({
        tab: aboutTab,
        href: about.href,
        pageTitle: about.title,
        state: 'unauthorized',
        opener: 'agent',
        lastActive,
      }),
      expect.objectContaining({
        tab: pricingTab,
        href: pricing.href,
        pageTitle: pricing.title,
        state: 'unauthorized',
        opener: 'user',
        lastActive,
      }),
    ])
    const RowSchema = z.looseObject({tab: z.string(), root: z.string(), authorize: z.string()})
    const [aboutRow, pricingRow] = z.tuple([RowSchema, RowSchema]).parse(listed)
    const code = z.string().parse(/#conciv_otp=(\d{6})/.exec(aboutRow.authorize)?.[1])
    expect(aboutRow.authorize).toBe(
      aiErrors.SIGN_IN_AGENT_PAGE({signInLink: `${about.href}#conciv_otp=${code}&conciv_opener=agent`}).message,
    )
    expect(pricingRow.authorize).toBe(
      aiErrors.SIGN_IN_USER_PAGE({signInLink: `${pricing.href}#conciv_otp=${code}`}).message,
    )
    const workInConciv =
      "Once it is signed in, do everything in it through conciv, the app's own login included: page_snapshot, then page_fill_form, page_click and page_wait, and check the result there."
    expect(aboutRow.authorize).toContain(workInConciv)
    expect(pricingRow.authorize).toContain(workInConciv)
    expect(await listedTabs({tab: pricingTab})).toEqual([pricingRow])
    const acted = await agent.callTool({
      name: 'execute_typescript',
      arguments: {typescriptCode: 'return 1', tab: pricingTab},
    })
    expect(acted).toMatchObject({isError: true})
    const refusal = aiErrors.TAB_NOT_AUTHORIZED({tab: pricingTab, href: pricing.href, authorize: pricingRow.authorize})
    expect(acted.content).toContainEqual({
      type: 'text',
      text: expect.stringContaining(`${aiErrors.TAB_NOT_AUTHORIZED.code}: ${refusal.message}`),
    })

    closing.close()
    await expect.poll(() => listedTabs({})).toEqual([pricingRow])

    await expect(browser.rpc.auth.exchange({code, opener: 'agent'})).resolves.toEqual({token: expect.any(String)})
    await expect(browser.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})
    await expect(browser.rpc.auth.issueCode()).rejects.toMatchObject({code: 'FORBIDDEN'})
    const {sessionId: first} = await browser.rpc.sessions.create()
    const {sessionId: second} = await browser.rpc.sessions.create()
    const openPage = async (sessionId: string, connectionId: string) => {
      const changes = (await browser.rpc.tabs.changes())[Symbol.asyncIterator]()
      await changes.next()
      const gone = new AbortController()
      const tab: BrowserTab = {
        id: pricingTab,
        url: pricing.href,
        title: pricing.title,
        focused: true,
        visible: true,
        opener: 'user',
      }
      const held = browser.rpc.tabs.open({sessionId, connectionId, tab}, {signal: gone.signal}).catch(() => undefined)
      await changes.next()
      await changes.return?.()
      return async () => {
        gone.abort()
        await held
      }
    }
    const shown = (session: string) =>
      expect.objectContaining({tab: pricingTab, state: 'visible', opener: 'agent', session})
    const closeFirst = await openPage(first, 'page-load-1')
    expect(await listedTabs({tab: pricingTab})).toEqual([shown(first)])
    await closeFirst()
    const closeReloaded = await openPage(first, 'page-load-2')
    expect(await listedTabs({})).toEqual([shown(first)])
    const closeSwitched = await openPage(second, 'page-load-2')
    expect(await listedTabs({tab: pricingTab})).toEqual([shown(second)])
    await closeReloaded()
    await closeSwitched()
    const ClosedSchema = z.looseObject({state: z.literal('closed'), closedAt: z.string(), session: z.string()})
    const [closedRow] = z.tuple([ClosedSchema]).parse(await listedTabs({tab: pricingTab}))
    expect(closedRow.session).toBe(second)
    const closedCall = await agent.callTool({
      name: 'execute_typescript',
      arguments: {typescriptCode: 'return 1', tab: pricingTab},
    })
    expect(closedCall.content).toContainEqual({
      type: 'text',
      text: expect.stringContaining(
        `${aiErrors.TAB_CLOSED.code}: ${aiErrors.TAB_CLOSED({tab: pricingTab, closedAt: closedRow.closedAt}).message}`,
      ),
    })
    const signedOut = await listing({})
    expect(signedOut).toEqual({
      tabs: [],
      signIn: {next: aiErrors.NO_PAGE_OPEN_NO_URL({root: pricingRow.root}).message},
    })
    expect(signedOut.signIn?.next).toContain(workInConciv)
  })
})
