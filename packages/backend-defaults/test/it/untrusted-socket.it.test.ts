import {describe, expect} from 'vitest'
import {z} from 'zod'
import {aiErrors} from '@conciv/errors'
import {test} from '../utils/engine-test.js'

describe('untrusted socket', () => {
  test("a browser that has not logged in may call only the login procedures, an agent sees its page as one to sign in from a link to the page that carries the engine's one live code, told to navigate its own browser's page there and to hand a user's page link to the user, and cannot act in it, the page is gone once it closes or signs in with that link, the browser may call everything once it logs in, and with no page left the agent is told how to get a sign-in link", async ({
    createEngine,
    untrusted,
    mcpAgent,
  }) => {
    const loadedAt = Date.parse('2026-12-12T09:30:00.000Z')
    const about = {href: 'http://localhost:5173/about', title: 'About us', opener: 'agent' as const, loadedAt}
    const pricing = {href: 'http://localhost:5173/pricing', title: 'Pricing', opener: 'user' as const, loadedAt}
    const engine = await createEngine()
    const agent = await mcpAgent(engine)
    const listing = async (args: {tab?: unknown}) =>
      z
        .object({tabs: z.array(z.record(z.string(), z.unknown())), signIn: z.object({next: z.string()}).optional()})
        .parse((await agent.callTool({name: 'list_tabs', arguments: args})).structuredContent)
    const listedTabs = async (args: {tab?: unknown}) => (await listing(args)).tabs
    const browser = untrusted(engine, about)
    const closing = untrusted(engine, pricing)

    await expect(browser.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    await expect(closing.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    const listed = await listedTabs({})
    const lastActive = '2026-12-12T09:30:00.000Z'
    expect(listed).toEqual([
      expect.objectContaining({
        href: about.href,
        pageTitle: about.title,
        state: 'unauthorized',
        opener: 'agent',
        lastActive,
      }),
      expect.objectContaining({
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
      aiErrors.SIGN_IN_AGENT_PAGE({signInLink: `${about.href}#conciv_otp=${code}`}).message,
    )
    expect(pricingRow.authorize).toBe(
      aiErrors.SIGN_IN_USER_PAGE({signInLink: `${pricing.href}#conciv_otp=${code}`}).message,
    )
    expect(await listedTabs({tab: aboutRow.tab})).toEqual([aboutRow])
    const acted = await agent.callTool({
      name: 'execute_typescript',
      arguments: {typescriptCode: 'return 1', tab: aboutRow.tab},
    })
    expect(acted).toMatchObject({isError: true})
    const refusal = aiErrors.TAB_NOT_AUTHORIZED({tab: aboutRow.tab, href: about.href, authorize: aboutRow.authorize})
    expect(acted.content).toContainEqual({
      type: 'text',
      text: expect.stringContaining(`${aiErrors.TAB_NOT_AUTHORIZED.code}: ${refusal.message}`),
    })

    closing.close()
    await expect.poll(() => listedTabs({})).toEqual([aboutRow])

    await expect(browser.rpc.auth.exchange({code})).resolves.toEqual({token: expect.any(String)})
    expect(await listing({})).toEqual({
      tabs: [],
      signIn: {next: aiErrors.NO_PAGE_OPEN_NO_URL({root: aboutRow.root}).message},
    })
    await expect(browser.rpc.sessions.list({})).resolves.toMatchObject({sessions: expect.any(Array)})
    await expect(browser.rpc.auth.issueCode()).rejects.toMatchObject({code: 'FORBIDDEN'})
  })
})
