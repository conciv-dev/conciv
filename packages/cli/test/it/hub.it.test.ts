import {describe, expect} from 'vitest'
import {z} from 'zod'
import {makeRpcClient} from '@conciv/client'
import {HUB_PROTOCOL, listEngines, prepareHome, recordHubConnection, registerEngine, withHomeDb} from '@conciv/home'
import {test} from '../utils/hub-test.js'
import {cli} from '../utils/cli.js'
import cliManifest from '../../package.json' with {type: 'json'}

describe('the hub', () => {
  test('an outside agent lists the open tabs, discovers and runs a tool with no tab and on a tab, gets the job id of a call still waiting for Allow and reads its result with wait_jobs, and an engine the hub must not reach is listed as unreachable', async ({
    createEngine,
    hub,
  }) => {
    const BROWSER_TAB = 'tab_00000000-0000-4000-8000-000000000001'
    const SHELF_URL = 'http://localhost:5173/shelf'
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/plant-shelf']}, {clock: 'test'})
    const home = await prepareHome(engine.home)
    withHomeDb(home, (db) => recordHubConnection(db, 'claude', Date.now()))
    const tab = engine.session.id
    const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const changes = (await widget.tabs.changes())[Symbol.asyncIterator]()
    await changes.next()
    const widgetGone = new AbortController()
    const open = widget.tabs.open(
      {
        sessionId: tab,
        connectionId: 'widget-1',
        tab: {id: BROWSER_TAB, url: SHELF_URL, title: 'Plant shelf', focused: true, visible: true},
      },
      {signal: widgetGone.signal},
    )
    await changes.next()
    const agent = await hub(engine.home)
    const call = (name: string, args: Record<string, unknown>) => agent.callTool(name, args)
    const firstJson = z.object({
      content: z
        .tuple([z.object({type: z.literal('text'), text: z.string().transform((text) => JSON.parse(text))})])
        .rest(z.unknown()),
    })

    expect(await agent.tools()).toContainEqual(
      expect.objectContaining({
        name: 'execute_typescript',
        inputSchema: expect.objectContaining({
          properties: expect.objectContaining({typescriptCode: expect.anything(), tab: expect.anything()}),
        }),
      }),
    )
    const listed = await call('list_tabs', {})
    expect(firstJson.parse(listed).content[0].text).toMatchObject({
      tabs: [
        {
          tab,
          href: SHELF_URL,
          pageTitle: 'Plant shelf',
          state: 'visible',
          browserTabs: [{id: BROWSER_TAB, href: SHELF_URL, pageTitle: 'Plant shelf', state: 'visible'}],
        },
      ],
    })
    expect(listed.content).toHaveLength(1)
    const tabsCommand = await cli(['tools', 'tabs'], {engine})
    expect(JSON.parse(tabsCommand.stdout)).toEqual({ok: true, data: listed.content})
    const labeled = await cli(['tools', 'shelf', 'label', 'fern', '--tab', tab], {engine})
    expect(JSON.parse(labeled.stdout)).toEqual({ok: true, data: {plant: 'fern'}})
    const notOpen = await cli(['tools', 'shelf', 'label', 'fern', '--tab', 'ses_not_open'], {engine})
    expect(`${notOpen.stdout}${notOpen.stderr}`).toContain(
      'tab ses_not_open is not open in any of the 1 running conciv dev servers.',
    )
    expect(await call('execute_typescript', {typescriptCode: "return 'fern'", tab: 'ses_not_open'})).toMatchObject({
      content: [
        {
          type: 'text',
          text: expect.stringContaining('tab ses_not_open is not open in any of the 1 running conciv dev servers.'),
        },
      ],
      isError: true,
    })

    expect(await call('discover_tools', {toolNames: ['shelf_label']})).toMatchObject({
      content: [{type: 'text', text: expect.stringContaining('Print a label for a plant on the shelf')}],
    })
    expect(await call('execute_typescript', {typescriptCode: "return 'fern'"})).toMatchObject({
      content: [{type: 'text', text: JSON.stringify({result: 'fern', logs: []})}],
    })
    expect(
      await call('execute_typescript', {typescriptCode: "return await external_shelf_label({plant: 'fern'})", tab}),
    ).toMatchObject({content: [{type: 'text', text: JSON.stringify({result: {plant: 'fern'}, logs: []})}]})

    const handedOff = firstJson.parse(
      await engine.clock.advance(
        call('execute_typescript', {typescriptCode: "return await external_shelf_restock({plant: 'ivy'})", tab}),
      ),
    ).content[0].text
    const job = z.object({result: z.object({job: z.string()})}).parse(handedOff).result.job
    expect(handedOff).toEqual({
      result: {job, status: 'running', wait: {tool: 'wait_jobs', input: {jobs: [job], tab}}},
      logs: [],
    })
    await engine.session.approve()
    expect(await call('wait_jobs', {jobs: [job], tab})).toMatchObject({
      content: [{type: 'text', text: expect.stringMatching(/"status":"completed".*restocked/)}],
    })

    const [row] = withHomeDb(home, listEngines)
    if (row?.mcpUrl === null || row === undefined) throw new Error('the engine wrote no MCP address')
    const offMachine = new URL(row.mcpUrl)
    offMachine.hostname = '192.0.2.1'
    withHomeDb(home, (db) => registerEngine(db, {...row, mcpUrl: offMachine.href}))
    expect(await call('list_tabs', {})).toMatchObject({
      content: [
        {
          type: 'text',
          text: `unreachable: ${row.root} (refused: its MCP address ${offMachine.host} is not on this machine)`,
        },
      ],
    })
    const otherPort = new URL(row.mcpUrl)
    otherPort.port = String(Number(otherPort.port) + 1)
    withHomeDb(home, (db) => registerEngine(db, {...row, mcpUrl: otherPort.href}))
    expect(await call('list_tabs', {})).toMatchObject({
      content: [
        {
          type: 'text',
          text: `unreachable: ${row.root} (refused: its MCP address ${otherPort.origin} is not the address whose /health proved its identity (${new URL(row.apiBase).origin}))`,
        },
      ],
    })
    withHomeDb(home, (db) => registerEngine(db, {...row, hubProtocol: HUB_PROTOCOL + 1}))
    expect(await call('list_tabs', {})).toMatchObject({
      content: [
        {
          type: 'text',
          text: `unreachable: ${row.root} (the engine speaks hub protocol ${HUB_PROTOCOL + 1} and this hub speaks ${HUB_PROTOCOL}; update the hub: npx -y @conciv/cli@${cliManifest.version} mcp serve --agent claude)`,
        },
      ],
    })

    widgetGone.abort()
    await expect(open).rejects.toThrow()
  })
})
