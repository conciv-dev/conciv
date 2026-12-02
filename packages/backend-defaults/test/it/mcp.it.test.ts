import {describe} from 'vitest'
import {z} from 'zod'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {makeRpcClient} from '@conciv/client'
import {CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER, CONCIV_SESSION_HEADER} from '@conciv/types/chat-types'
import {test} from '../utils/engine-test.js'
import {aiErrors} from '@conciv/errors'

describe.concurrent('agent tools', () => {
  test('a capability answers, an oversized answer is truncated, a photo comes back as an image, and a direct tool is called by name', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/shelf']})

    expect(await engine.session.tool('shelf_count').call({shelf: 'poetry'})).toEqual({shelf: 'poetry', count: 3})

    const dumped = await engine.session.tool('shelf_dump').failure({})
    expect(dumped.message).toContain('the serialized result is')
    expect(dumped.message).toContain('the cap is 50000')

    expect(await engine.session.tool('shelf_photo').call({})).toContainEqual(
      expect.objectContaining({
        type: 'image',
        data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        mimeType: 'image/png',
      }),
    )

    expect(await engine.session.tool('shelf_reset').call({})).toEqual({reset: true})
  })

  test('the outside agent reads the tool description and catalog, discovers a capability, and a call with no tab fails with its declared code', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/shelf'], hubAccess: 'open'})
    const outside = engine.outside()

    const described = await outside.describe()
    expect(described.execute).toMatch(
      /^Run TypeScript in a secure sandbox wired to this project\. Every capability is an async external_\* function; call discover_tools first for their typed signatures\./,
    )
    expect(described.execute).toContain('shelf_count')
    expect(described.execute).not.toContain('shelf_reset')
    expect(described.discover).toMatch(
      /^Return the full TypeScript signature, description and declared errors of named sandbox capabilities\./,
    )

    const discovered = await outside.discover(['shelf_count'])
    expect(discovered.isError).toBeUndefined()
    expect(discovered.content).toContainEqual(
      expect.objectContaining({type: 'text', text: expect.stringContaining('Count the books on a shelf')}),
    )

    const refused = await outside.call('shelf_count', {shelf: 'poetry'})
    expect(refused.isError).toBe(true)
    expect(refused.content).toContainEqual(
      expect.objectContaining({type: 'text', text: expect.stringContaining(`"code":"${aiErrors.NO_TAB.code}"`)}),
    )
    expect(refused.content).toContainEqual(
      expect.objectContaining({
        type: 'text',
        text: expect.stringContaining(`${aiErrors.NO_TAB.code}: ${aiErrors.NO_TAB.message}`),
      }),
    )
  })

  test('a malformed session header is refused', async ({createEngine, expect}) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/shelf']})

    const refused = await fetch(`${engine.address.apiBase}/api/mcp?conciv_auth_token=${engine.address.token}`, {
      method: 'POST',
      headers: {'conciv-session-id': 'bad', 'content-type': 'application/json'},
      body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/list'}),
    })
    expect(refused.status).toBe(400)
    expect(await refused.json()).toEqual({message: 'invalid session id (must be ours)'})
  })

  test('with project access the hub lists the open tabs, a call into one waits until the user allows it, one still waiting after 10 s answers its job id and tab, only the hub reads its result with wait_jobs, and the user can still stop one', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine(
      {plugins: ['./test/fixtures/plugins/desk'], hubAccess: 'project'},
      {clock: 'test'},
    )
    const tab = engine.session.id
    const BROWSER_TAB = 'tab_00000000-0000-4000-8000-000000000001'
    const DESK_URL = 'http://localhost:5173/desk'
    const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const changes = (await widget.tabs.changes())[Symbol.asyncIterator]()
    await changes.next()
    const widgetGone = new AbortController()
    const open = widget.tabs.open(
      {
        sessionId: tab,
        connectionId: 'widget-1',
        tab: {id: BROWSER_TAB, url: DESK_URL, title: 'Desk', focused: true, visible: true},
      },
      {signal: widgetGone.signal},
    )
    await changes.next()
    const url = `${engine.address.apiBase}/api/mcp?conciv_auth_token=${engine.address.token}`
    const connect = async (headers: Record<string, string>) => {
      const client = new Client({name: 'mcp-it', version: '0.0.0'})
      await client.connect(new StreamableHTTPClientTransport(new URL(url), {requestInit: {headers}}))
      return client
    }
    const hub = await connect({[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: 'terminal'})
    const chat = await connect({[CONCIV_SESSION_HEADER]: tab})
    const HandedOffSchema = z.object({
      content: z.tuple([z.object({text: z.string().transform((text) => JSON.parse(text))})]).rest(z.unknown()),
    })
    const echo = (text: string) =>
      hub.callTool({
        name: 'execute_typescript',
        arguments: {typescriptCode: `return await external_desk_echo({text: '${text}'})`, tab},
      })
    const handedOffJob = (reply: unknown): string =>
      z
        .object({result: z.object({job: z.string().startsWith('cm_')})})
        .parse(HandedOffSchema.parse(reply).content[0].text).result.job

    expect(await hub.callTool({name: 'list_tabs', arguments: {}})).toMatchObject({
      structuredContent: {
        tabs: [{tab, href: DESK_URL, pageTitle: 'Desk', state: 'visible', browserTabs: [{id: BROWSER_TAB}]}],
      },
    })
    expect(await hub.callTool({name: 'list_tabs', arguments: {tab: 'ses_not_open'}})).toMatchObject({
      structuredContent: {tabs: []},
    })

    const handedOff = await engine.clock.advance(echo('Hello'))
    const job = handedOffJob(handedOff)
    expect(HandedOffSchema.parse(handedOff).content[0].text).toEqual({
      result: {job, status: 'running', wait: {tool: 'wait_jobs', input: {jobs: [job], tab}}},
      logs: [],
    })
    expect(
      HandedOffSchema.parse(
        await engine.clock.advance(hub.callTool({name: 'wait_jobs', arguments: {jobs: [job], tab}})),
      ).content[0].text,
    ).toEqual({jobs: [{job, status: 'running', wait: {tool: 'wait_jobs', input: {jobs: [job], tab}}}]})
    await engine.session.approve()
    expect(await chat.callTool({name: 'wait_jobs', arguments: {}})).toMatchObject({
      content: [{type: 'text', text: '{"jobs":[]}'}],
    })
    expect(await hub.callTool({name: 'wait_jobs', arguments: {jobs: [job], tab}})).toMatchObject({
      content: [{type: 'text', text: expect.stringMatching(/"status":"completed".*Hello/)}],
    })

    const stoppedJob = handedOffJob(await engine.clock.advance(echo('Again')))
    await engine.session.stop()
    expect(await hub.callTool({name: 'wait_jobs', arguments: {jobs: [stoppedJob], tab}})).toMatchObject({
      content: [{type: 'text', text: expect.stringContaining(`{"job":"${stoppedJob}","status":"cancelled"`)}],
    })

    const asked = await engine.event('permission.asked')
    const early = echo('Early')
    await asked.arrived
    await engine.session.stop()
    expect(await early).toMatchObject({
      content: [{type: 'text', text: expect.stringContaining('was stopped before it finished')}],
      isError: true,
    })

    await hub.close()
    await chat.close()
    widgetGone.abort()
    await expect(open).rejects.toThrow()
  })
})
