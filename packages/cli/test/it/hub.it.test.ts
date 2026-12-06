import {describe, expect} from 'vitest'
import {z} from 'zod'
import {makeRpcClient} from '@conciv/client'
import {HUB_PROTOCOL, listEngines, prepareHome, recordHubConnection, registerEngine, withHomeDb} from '@conciv/home'
import {test} from '../utils/hub-test.js'
import {cliErrors} from '@conciv/errors'
import {approvalSettledEvent} from '@conciv/types/chat-event-types'

describe('the hub', () => {
  const BROWSER_TAB = 'tab_00000000-0000-4000-8000-000000000001'

  const SHELF_URL = 'http://localhost:5173/shelf'

  const TextReplySchema = z.object({content: z.tuple([z.object({type: z.literal('text'), text: z.string()})])})

  function readText(reply: unknown): unknown {
    return JSON.parse(TextReplySchema.parse(reply).content[0].text)
  }

  test("an outside agent lists the open tabs with the project's instructions, runs a script on one, and reads a script still running after 10 s with wait_jobs; a background job it starts is its own: wait_jobs returns it to that agent alone and never to the chat, and still answers it after the engine restarts; and a spec 2025 agent with no session still gets its answers (nothing can expire while it idles)", async ({
    createEngine,
    hub,
    rawHub,
  }) => {
    const engine = await createEngine(
      {plugins: ['./test/fixtures/plugins/plant-shelf'], hubAccess: 'open', systemPrompt: 'Water plants before noon.'},
      {clock: 'test'},
    )
    withHomeDb(await prepareHome(engine.home), (db) => {
      recordHubConnection(db, 'claude', Date.now())
      recordHubConnection(db, 'codex', Date.now())
    })
    const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const {sessionId: tab} = await widget.sessions.create()
    await widget.sessions.rename({sessionId: tab, title: 'Plant shelf'})
    const openWidget = async () => {
      const changes = (await widget.tabs.changes())[Symbol.asyncIterator]()
      await changes.next()
      const gone = new AbortController()
      const open = widget.tabs.open(
        {
          sessionId: tab,
          connectionId: 'widget-1',
          tab: {id: BROWSER_TAB, url: SHELF_URL, title: 'Plant shelf', focused: true, visible: true},
        },
        {signal: gone.signal},
      )
      await changes.next()
      await changes.return?.()
      return {gone, open}
    }
    const first = await openWidget()
    const agent = await hub(engine.home)

    const tools = await agent.tools()
    expect(tools.map((tool) => tool.name)).toEqual(['list_tabs', 'execute_typescript', 'discover_tools', 'wait_jobs'])
    expect(tools.find((tool) => tool.name === 'execute_typescript')?.description).toContain('call discover_tools first')

    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [
        expect.objectContaining({
          tab,
          href: SHELF_URL,
          pageTitle: 'Plant shelf',
          state: 'visible',
          browserTabs: [{id: BROWSER_TAB, href: SHELF_URL, pageTitle: 'Plant shelf', state: 'visible'}],
          instructions: 'Water plants before noon.',
        }),
      ],
      unreachable: [],
    })

    expect(readText(await agent.callTool('execute_typescript', {typescriptCode: "return 'fern'", tab}))).toEqual({
      result: 'fern',
      logs: [],
    })

    const handedOff = readText(
      await engine.clock.advance(
        agent.callTool('execute_typescript', {
          typescriptCode: "return await external_shelf_water({plant: 'fern'})",
          tab,
        }),
      ),
    )
    const {result} = z.object({result: z.object({job: z.string()})}).parse(handedOff)
    expect(handedOff).toEqual({
      result: {job: result.job, status: 'running', wait: {tool: 'wait_jobs', input: {jobs: [result.job], tab}}},
      logs: [],
    })
    await expect(engine.rpc.call('plant-shelf', 'watered', {plant: 'fern'})).resolves.toEqual({plant: 'fern', told: 1})

    expect(readText(await agent.callTool('wait_jobs', {jobs: [result.job], tab}))).toEqual({
      jobs: [{job: result.job, status: 'completed', output: expect.stringContaining('fern is watered')}],
    })

    const waterLater = (plant: string) =>
      agent.callTool('execute_typescript', {
        typescriptCode: `return await external_shelf_water_later({plant: '${plant}'})`,
        tab,
      })
    expect(readText(await waterLater('ivy'))).toEqual({result: {plant: 'ivy', watering: true}, logs: []})
    await expect(engine.rpc.call('plant-shelf', 'watered', {plant: 'ivy'})).resolves.toEqual({plant: 'ivy', told: 1})
    const codex = await hub(engine.home, 'codex')
    expect(readText(await codex.callTool('wait_jobs', {tab}))).toEqual({jobs: []})
    expect(readText(await agent.callTool('wait_jobs', {tab}))).toEqual({
      jobs: [{job: expect.any(String), status: 'completed', output: 'ivy is watered'}],
    })
    expect(JSON.stringify((await widget.chat.hydrate({sessionId: tab})).messages)).not.toContain('ivy is watered')

    expect(readText(await waterLater('moss'))).toEqual({result: {plant: 'moss', watering: true}, logs: []})
    first.gone.abort()
    await expect(first.open).rejects.toThrow()
    await engine.restart()
    const second = await openWidget()
    expect(readText(await agent.callTool('wait_jobs', {tab}))).toEqual({
      jobs: [{job: expect.any(String), status: 'cancelled', error: 'Interrupted by server restart.'}],
    })

    expect(readText(await rawHub(engine.home).request('tools/call', {name: 'list_tabs', arguments: {}}))).toEqual({
      tabs: [expect.objectContaining({tab})],
      unreachable: [],
    })

    second.gone.abort()
    await expect(second.open).rejects.toThrow()
  })

  test('an engine the hub cannot use is listed as unreachable and a call is refused with why: one that speaks a newer hub protocol, one too old to record an MCP address, and one whose MCP address is off this machine', async ({
    createEngine,
    hub,
  }) => {
    const engine = await createEngine({})
    const home = await prepareHome(engine.home)
    const [row] = withHomeDb(home, listEngines)
    if (row === undefined) throw new Error('the engine registered no row')
    const agent = await hub(engine.home)

    withHomeDb(home, (db) => registerEngine(db, {...row, hubProtocol: HUB_PROTOCOL + 1}))
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [],
      unreachable: [
        {
          root: row.root,
          error: `the engine speaks hub protocol ${HUB_PROTOCOL + 1} and this hub speaks ${HUB_PROTOCOL}; update the hub: npx -y @conciv/cli@latest mcp serve --agent claude`,
        },
      ],
    })

    withHomeDb(home, (db) => registerEngine(db, {...row, hubProtocol: HUB_PROTOCOL, mcpUrl: null}))
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [],
      unreachable: [{root: row.root, error: cliErrors.NO_MCP_URL({root: row.root}).message}],
    })
    expect(await agent.callTool('execute_typescript', {typescriptCode: 'return 1'})).toMatchObject({
      content: [
        {
          type: 'text',
          text: cliErrors.NO_USABLE_RUNNER({named: `${row.root} (${cliErrors.NO_MCP_URL({root: row.root}).message})`})
            .message,
        },
      ],
      isError: true,
    })

    withHomeDb(home, (db) =>
      registerEngine(db, {...row, hubProtocol: HUB_PROTOCOL, mcpUrl: 'http://192.0.2.1:4100/api/mcp'}),
    )
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [],
      unreachable: [
        {
          root: row.root,
          error: `the conciv engine at ${row.root} records an MCP address that is not on this machine; the hub refuses to send to it`,
        },
      ],
    })
  })

  test('with project access an Allow the user gives answers the agent, an agent that cancels its call while the Allow card waits takes the card away, a call with no tab runs outside any tab while one dev server runs and is refused once two do, a tab no engine has open is not open, and a disconnected agent is told so', async ({
    createEngine,
    hub,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/plant-shelf'], hubAccess: 'project'})
    withHomeDb(await prepareHome(engine.home), (db) => recordHubConnection(db, 'claude', Date.now()))
    const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const tab = engine.session.id
    const changes = (await widget.tabs.changes())[Symbol.asyncIterator]()
    await changes.next()
    void widget.tabs
      .open({
        sessionId: tab,
        connectionId: 'widget-1',
        tab: {id: BROWSER_TAB, url: SHELF_URL, title: 'Plant shelf', focused: true, visible: true},
      })
      .catch(() => undefined)
    await changes.next()
    await changes.return?.()
    const agent = await hub(engine.home)

    expect(readText(await agent.callTool('execute_typescript', {typescriptCode: "return 'outside'"}))).toEqual({
      result: 'outside',
      logs: [],
    })
    const {sessionId: closed} = await widget.sessions.create()
    expect(await agent.callTool('discover_tools', {toolNames: ['shelf_label'], tab: closed})).toMatchObject({
      content: [{type: 'text', text: cliErrors.HUB_TAB_NOT_OPEN({tab: closed}).message}],
      isError: true,
    })

    const asked = await engine.event('permission.asked')
    const discovering = agent.callTool('discover_tools', {toolNames: ['shelf_label'], tab})
    await asked.arrived
    await engine.session.approve()
    expect(await discovering).toMatchObject({
      content: [{type: 'text', text: expect.stringContaining('shelf_label')}],
    })

    const askedAgain = await engine.event('permission.asked')
    const cancel = new AbortController()
    const watering = agent.callTool(
      'execute_typescript',
      {typescriptCode: "return await external_shelf_water({plant: 'fern'})", tab},
      {signal: cancel.signal},
    )
    await askedAgain.arrived
    expect((await widget.chat.hydrate({sessionId: tab})).pendingApprovals).toHaveLength(1)
    const events = (await widget.chat.events({sessionId: tab}))[Symbol.asyncIterator]()
    const settled = async (): Promise<void> => {
      const next = await events.next()
      if (next.done === true) throw new Error('the chat events ended before the Allow card was taken away')
      if (approvalSettledEvent.parse(next.value) !== null) return
      return settled()
    }
    cancel.abort()
    await expect(watering).rejects.toThrow()
    await settled()
    await events.return?.()
    expect((await widget.chat.hydrate({sessionId: tab})).pendingApprovals).toEqual([])

    const codex = await hub(engine.home, 'codex')
    const disconnected = expect.stringContaining('Codex is disconnected from conciv')
    expect(readText(await codex.callTool('list_tabs', {}))).toEqual({
      tabs: [],
      unreachable: [{root: expect.any(String), error: disconnected}],
    })
    expect(await codex.callTool('discover_tools', {toolNames: ['shelf_label'], tab})).toMatchObject({
      content: [{type: 'text', text: disconnected}],
      isError: true,
    })

    const second = await createEngine({}, {home: engine.home})
    expect(second.home).toBe(engine.home)
    expect(await agent.callTool('execute_typescript', {typescriptCode: 'return 1'})).toMatchObject({
      content: [{type: 'text', text: expect.stringMatching(/^more than one conciv dev server is running \(/)}],
      isError: true,
    })
  })
})
