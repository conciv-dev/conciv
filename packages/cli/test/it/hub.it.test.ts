import {once} from 'node:events'
import {createServer} from 'node:http'
import {describe, expect} from 'vitest'
import {z} from 'zod'
import {makeBrowserEngineConnection, makeEngineRpcClient, makeRpcClient} from '@conciv/client'
import {HUB_PROTOCOL, listEngines, prepareHome, recordHubConnection, registerEngine, withHomeDb} from '@conciv/home'
import type {Engine} from '@conciv/backend-test-utils'
import type {ConcivConfig} from '@conciv/types/config-types'
import {test} from '../utils/hub-test.js'
import cliManifest from '../../package.json' with {type: 'json'}
import {cli} from '../utils/cli.js'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {aiErrors, cliErrors} from '@conciv/errors'
import {ChatEventType} from '@conciv/types/chat-event-types'
import {pendingAsks, permissionActivity, PermissionRowContentSchema} from '@conciv/types/permission-rows'
import {CONCIV_SESSION_HEADER} from '@conciv/types/chat-types'

describe('the hub', () => {
  const BROWSER_TAB = 'tab_00000000-0000-4000-8000-000000000001'

  const SECOND_TAB = 'tab_00000000-0000-4000-8000-000000000002'

  const PRICING_TAB = 'tab_00000000-0000-4000-8000-000000000003'

  const SHELF_URL = 'http://localhost:5173/shelf'

  const CLAUDE_SESSION = '7c0d2f4e-5b1a-4c3d-9e8f-0a1b2c3d4e5f'

  const SHELF: ConcivConfig = {
    plugins: ['./test/fixtures/plugins/plant-shelf'],
    hubAccess: 'project',
    systemPrompt: 'Water plants before noon.',
  }

  const TextReplySchema = z.object({content: z.tuple([z.object({type: z.literal('text'), text: z.string()})])})

  function readText(reply: unknown): unknown {
    return JSON.parse(TextReplySchema.parse(reply).content[0].text)
  }

  async function openShelf(engine: Engine) {
    withHomeDb(await prepareHome(engine.home), (db) => {
      recordHubConnection(db, 'claude', Date.now())
      recordHubConnection(db, 'codex', Date.now())
      recordHubConnection(db, 'gemini-cli', Date.now())
    })
    const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const {sessionId} = await widget.sessions.create()
    await widget.sessions.rename({sessionId, title: 'Plant shelf'})
    const openWidget = async (session = sessionId, connectionId = 'widget-1', id = BROWSER_TAB, visible = true) => {
      const changes = (await widget.tabs.changes())[Symbol.asyncIterator]()
      await changes.next()
      const gone = new AbortController()
      const ended = widget.tabs
        .open(
          {
            sessionId: session,
            connectionId,
            tab: {id, url: SHELF_URL, title: 'Plant shelf', focused: true, visible},
          },
          {signal: gone.signal},
        )
        .then(
          () => undefined,
          (error: unknown) => error,
        )
      await changes.next()
      await changes.return?.()
      return async () => {
        gone.abort()
        expect(await ended).toBeInstanceOf(Error)
      }
    }
    const tabWidget = makeRpcClient(engine.address.apiBase, {
      token: engine.address.token,
      headers: {[CONCIV_SESSION_HEADER]: sessionId},
    })
    const allowed = async <Answer>(call: () => Promise<Answer>): Promise<Answer> => {
      const asked = await engine.event('permission.asked')
      const answer = call()
      await asked.arrived
      const [ask] = pendingAsks((await widget.chat.hydrate({sessionId})).messages)
      await tabWidget.chat.permissionDecision({approvalId: z.string().parse(ask?.approvalId), reply: 'always'})
      return answer
    }
    const watchCards = async () => {
      const events = (await widget.chat.events({sessionId}))[Symbol.asyncIterator]()
      const settled = async (): Promise<void> => {
        const next = await events.next()
        if (next.done === true) throw new Error('the chat events ended before the Allow card was taken away')
        const row =
          next.value.type === ChatEventType.ACTIVITY_SNAPSHOT &&
          next.value.activityType === permissionActivity.activityType
            ? PermissionRowContentSchema.safeParse(next.value.content).data
            : undefined
        if (row === undefined || row.status === 'pending') return settled()
        await events.return?.()
      }
      return settled
    }
    return {widget, sessionId, tab: BROWSER_TAB, openWidget, allowed, watchCards}
  }

  test("an outside agent lists the open tabs with the project's instructions and a page still waiting for its login code, as conciv tools tabs does, runs a script on one once the user allows it even though its Claude session id came with it, runs one outside any tab in its own agent session, is told a tab no engine has open is not open, and reads a script still running after 10 s with wait_jobs; an agent that cancels its call while the Allow card waits takes the card away, and a disconnected agent is told so", async ({
    createEngine,
    hub,
    rawHub,
  }) => {
    const engine = await createEngine(SHELF, {clock: 'test'})
    const {widget, sessionId, tab, openWidget, allowed, watchCards} = await openShelf(engine)
    await openWidget()
    const agent = await hub(engine.home, 'claude', {CLAUDE_CODE_SESSION_ID: CLAUDE_SESSION})
    const tools = await agent.tools()
    expect(tools.map((tool) => tool.name)).toEqual(['list_tabs', 'execute_typescript', 'discover_tools', 'wait_jobs'])
    expect(tools.find((tool) => tool.name === 'execute_typescript')?.description).toContain('call discover_tools first')
    expect(tools.find((tool) => tool.name === 'discover_tools')?.description).toContain('Pass an empty toolNames')
    expect(tools.find((tool) => tool.name === 'list_tabs')?.description).toContain('state unauthorized')
    const alwaysLoaded = {'anthropic/alwaysLoad': true}
    expect(await rawHub(engine.home).request('tools/list', {})).toMatchObject({
      tools: tools.map((tool) => ({name: tool.name, _meta: alwaysLoaded})),
    })

    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [
        expect.objectContaining({
          tab,
          href: SHELF_URL,
          pageTitle: 'Plant shelf',
          state: 'visible',
          session: expect.objectContaining({id: sessionId, title: 'Plant shelf'}),
          instructions: 'Water plants before noon.',
        }),
      ],
      unreachable: [],
    })
    const unpaired = makeBrowserEngineConnection(new URL(engine.address.apiBase).origin, {
      page: () => ({href: 'http://localhost:5173/pricing', title: 'Pricing', tab: PRICING_TAB}),
    })
    await expect(makeEngineRpcClient(() => unpaired).sessions.list({})).rejects.toThrow(
      'this connection is not trusted',
    )
    const unauthorized = expect.objectContaining({
      tab: PRICING_TAB,
      href: 'http://localhost:5173/pricing',
      pageTitle: 'Pricing',
      state: 'unauthorized',
      authorize: expect.stringContaining('the 6-digit code printed in the terminal running the dev server'),
    })
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [expect.objectContaining({tab, state: 'visible'}), unauthorized],
      unreachable: [],
    })
    const toolsTabs = await cli(['tools', 'tabs'], {engine})
    expect(JSON.parse(toolsTabs.stdout)).toEqual({
      ok: true,
      data: {tabs: [expect.objectContaining({tab, state: 'visible'}), unauthorized], unreachable: []},
    })
    unpaired.dispose()

    expect(
      readText(await allowed(() => agent.callTool('execute_typescript', {typescriptCode: "return 'fern'", tab}))),
    ).toEqual({result: 'fern', logs: []})
    expect(readText(await agent.callTool('execute_typescript', {typescriptCode: "return 'outside'"}))).toEqual({
      result: 'outside',
      logs: [],
    })
    expect((await widget.sessions.list({includeHidden: true})).sessions).toContainEqual(
      expect.objectContaining({native: expect.objectContaining({nativeId: CLAUDE_SESSION})}),
    )
    const unknown = `tab_${crypto.randomUUID()}`
    expect(await agent.callTool('discover_tools', {toolNames: ['shelf_label'], tab: unknown})).toMatchObject({
      content: [{type: 'text', text: cliErrors.HUB_TAB_NOT_OPEN({tab: unknown}).message}],
      isError: true,
    })

    const gemini = await hub(engine.home, 'gemini-cli')
    const geminiCardSettled = await watchCards()
    const asked = await engine.event('permission.asked')
    const cancel = new AbortController()
    const cancelled = gemini.callTool('discover_tools', {toolNames: ['shelf_label'], tab}, {signal: cancel.signal})
    await asked.arrived
    expect(pendingAsks((await widget.chat.hydrate({sessionId})).messages)).toHaveLength(1)
    cancel.abort()
    await expect(cancelled).rejects.toThrow()
    await geminiCardSettled()
    expect(pendingAsks((await widget.chat.hydrate({sessionId})).messages)).toEqual([])

    const opencode = await hub(engine.home, 'opencode')
    const disconnected = expect.stringContaining('is disconnected from conciv')
    expect(readText(await opencode.callTool('list_tabs', {}))).toEqual({
      tabs: [],
      unreachable: [{root: expect.any(String), error: disconnected}],
    })
    expect(await opencode.callTool('discover_tools', {toolNames: ['shelf_label'], tab})).toMatchObject({
      content: [{type: 'text', text: disconnected}],
      isError: true,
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
  })

  test('a background job an outside agent starts is its own: wait_jobs returns it to that agent alone and never to the chat, even after the widget tab closed, and still answers it after the engine restarts; a spec 2025 agent with no session still gets its answers (nothing can expire while it idles); one browser tab id names the tab across a reload and a session switch, where a page tool with no tabId runs in that tab though its session has two, as does conciv tools with --tab naming either when Claude runs it, and wait_jobs still finds a job started before the switch but never one another tab started, and once the page closes a call, conciv tools with --tab included, is told it closed and list_tabs and conciv tools tabs --closed list it only when asked for it; and a call with no tab is refused once two dev servers run', async ({
    createEngine,
    hub,
    rawHub,
  }) => {
    const engine = await createEngine(SHELF, {clock: 'test'})
    const {widget, sessionId, tab, openWidget, allowed, watchCards} = await openShelf(engine)
    const closeFirst = await openWidget()
    const agent = await hub(engine.home, 'claude')
    const waterLater = (plant: string) =>
      agent.callTool('execute_typescript', {
        typescriptCode: `return await external_shelf_water_later({plant: '${plant}'})`,
        tab,
      })
    expect(readText(await allowed(() => waterLater('ivy')))).toEqual({result: {plant: 'ivy', watering: true}, logs: []})
    await expect(engine.rpc.call('plant-shelf', 'watered', {plant: 'ivy'})).resolves.toEqual({plant: 'ivy', told: 1})
    await closeFirst()
    const codex = await hub(engine.home, 'codex')
    expect(readText(await codex.callTool('wait_jobs', {tab}))).toEqual({jobs: []})
    expect(readText(await agent.callTool('wait_jobs', {tab}))).toEqual({
      jobs: [{job: expect.any(String), status: 'completed', output: 'ivy is watered'}],
    })
    expect(JSON.stringify((await widget.chat.hydrate({sessionId})).messages)).not.toContain('ivy is watered')

    const closeReopened = await openWidget()
    expect(readText(await waterLater('moss'))).toEqual({result: {plant: 'moss', watering: true}, logs: []})
    await closeReopened()
    await engine.restart()
    await openWidget()
    expect(readText(await agent.callTool('wait_jobs', {tab}))).toEqual({
      jobs: [{job: expect.any(String), status: 'cancelled', error: 'Interrupted by server restart.'}],
    })

    const uninitialized = rawHub(engine.home)
    expect(readText(await uninitialized.request('tools/call', {name: 'list_tabs', arguments: {}}))).toEqual({
      tabs: [expect.objectContaining({tab})],
      unreachable: [],
    })
    expect(uninitialized.heard()).toEqual([
      {
        jsonrpc: '2.0',
        id: 1,
        result: {
          content: [{type: 'text', text: expect.any(String)}],
          structuredContent: {tabs: [expect.objectContaining({tab})], unreachable: []},
        },
      },
    ])

    const serverInfo = {name: 'conciv', version: cliManifest.version}
    const fixedLists = {tools: {listChanged: false}}
    const instructions = expect.stringMatching(
      /^Use these conciv tools to see and drive the running app: [^.]*conciv browser tabs[\s\S]*list_tabs first[\s\S]*discover_tools[\s\S]*execute_typescript[\s\S]*wait_jobs/,
    )
    const noSuchTool = {content: [{type: 'text', text: 'conciv has no tool no_such_tool'}], isError: true}
    const ToolAnswerSchema = z.object({content: z.unknown(), isError: z.unknown()})
    const v2025 = rawHub(engine.home, 'codex')
    const opened = await v2025.request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: {name: 'wire-check', version: '1'},
    })
    expect(
      z.object({capabilities: z.unknown(), serverInfo: z.unknown(), instructions: z.unknown()}).parse(opened),
    ).toEqual({capabilities: fixedLists, serverInfo, instructions})
    v2025.notify('notifications/initialized', {})
    await v2025.request('ping', {})
    await v2025.request('no/such_method', {})
    expect(ToolAnswerSchema.parse(await v2025.request('tools/call', {name: 'no_such_tool', arguments: {}}))).toEqual(
      noSuchTool,
    )
    v2025.notify('notifications/cancelled', {requestId: 999})
    await v2025.request('subscriptions/listen', {})
    const rawCardSettled = await watchCards()
    const rawAsked = await engine.event('permission.asked')
    v2025.write({
      jsonrpc: '2.0',
      id: 'held',
      method: 'tools/call',
      params: {name: 'discover_tools', arguments: {toolNames: ['shelf_label'], tab}},
    })
    await rawAsked.arrived
    expect(pendingAsks((await widget.chat.hydrate({sessionId})).messages)).toHaveLength(1)
    v2025.notify('notifications/cancelled', {requestId: 'held'})
    await rawCardSettled()
    await v2025.request('ping', {})
    expect(v2025.heard()).not.toContainEqual(expect.objectContaining({id: 'held'}))
    expect(v2025.heard()).toMatchObject([
      {id: 1, result: {}},
      {id: 2, result: {}},
      {id: 3, error: {}},
      {id: 4, result: {}},
      {id: 5, error: {}},
      {id: 6, result: {}},
    ])

    const envelope = {
      _meta: {
        'io.modelcontextprotocol/protocolVersion': '2026-07-28',
        'io.modelcontextprotocol/clientInfo': {name: 'wire-check', version: '1'},
        'io.modelcontextprotocol/clientCapabilities': {},
      },
    }
    const v2026 = rawHub(engine.home)
    const discovered = await v2026.request('server/discover', envelope)
    expect(
      z
        .object({
          _meta: z.object({'io.modelcontextprotocol/serverInfo': z.unknown()}),
          capabilities: z.unknown(),
          instructions: z.unknown(),
        })
        .parse(discovered),
    ).toEqual({_meta: {'io.modelcontextprotocol/serverInfo': serverInfo}, capabilities: fixedLists, instructions})
    await v2026.request('ping', envelope)
    await v2026.request('no/such_method', envelope)
    expect(
      ToolAnswerSchema.parse(await v2026.request('tools/call', {...envelope, name: 'no_such_tool', arguments: {}})),
    ).toEqual(noSuchTool)
    const listed = await v2026.request('tools/call', {...envelope, name: 'list_tabs', arguments: {}})
    expect(z.object({structuredContent: z.unknown()}).parse(listed)).toEqual({
      structuredContent: {tabs: [expect.objectContaining({tab})], unreachable: []},
    })
    expect(v2026.heard()).toMatchObject([
      {id: 1, result: {}},
      {id: 2, error: {}},
      {id: 3, error: {}},
      {id: 4, result: {}},
      {id: 5, result: {}},
    ])

    expect(readText(await waterLater('fern'))).toEqual({result: {plant: 'fern', watering: true}, logs: []})
    const inTab = () =>
      agent.callTool('execute_typescript', {typescriptCode: 'return await external_shelf_tab({})', tab})
    await openWidget(sessionId, 'widget-2')
    expect(readText(await inTab())).toEqual({result: {tab}, logs: []})
    const {sessionId: switched} = await widget.sessions.create()
    const closeSwitched = await openWidget(switched, 'widget-3', tab, false)
    await openWidget(switched, 'widget-4', SECOND_TAB)
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [
        expect.objectContaining({tab: SECOND_TAB, state: 'visible', session: expect.objectContaining({id: switched})}),
        expect.objectContaining({tab, state: 'hidden', session: expect.objectContaining({id: switched})}),
      ],
      unreachable: [],
    })
    const inSecond = await cli(['tools', 'shelf', 'tab', '--tab', SECOND_TAB], {engine, env: {CLAUDECODE: '1'}})
    expect(JSON.parse(inSecond.stdout)).toEqual({ok: true, data: {tab: SECOND_TAB}})
    const inHidden = await cli(['tools', 'shelf', 'tab', '--tab', tab], {engine, env: {CLAUDECODE: '1'}})
    expect(JSON.parse(inHidden.stdout)).toEqual({ok: true, data: {tab}})
    expect(readText(await inTab())).toEqual({result: {tab}, logs: []})
    expect(
      readText(
        await agent.callTool('execute_typescript', {
          typescriptCode: "return await external_shelf_water_later({plant: 'rose'})",
          tab: SECOND_TAB,
        }),
      ),
    ).toEqual({result: {plant: 'rose', watering: true}, logs: []})
    await expect(engine.rpc.call('plant-shelf', 'watered', {plant: 'fern'})).resolves.toEqual({plant: 'fern', told: 2})
    expect(readText(await agent.callTool('wait_jobs', {tab}))).toEqual({
      jobs: [{job: expect.any(String), status: 'completed', output: 'fern is watered'}],
    })
    expect(readText(await agent.callTool('wait_jobs', {tab: SECOND_TAB}))).toEqual({
      jobs: [{job: expect.any(String), status: 'completed', output: 'fern is watered'}],
    })
    await closeSwitched()
    expect(await inTab()).toMatchObject({
      content: [{type: 'text', text: `${aiErrors.TAB_CLOSED.code}: ${aiErrors.TAB_CLOSED({tab}).message}`}],
      isError: true,
    })
    const inClosed = await cli(['tools', 'shelf', 'tab', '--tab', tab], {engine, env: {CLAUDECODE: '1'}})
    expect(inClosed.exitCode).toBe(1)
    expect(JSON.parse(inClosed.stdout)).toEqual({
      ok: false,
      error: {kind: 'user', message: cliErrors.TAB_CLOSED({tab}).message, hint: cliErrors.TAB_CLOSED({tab}).fix},
    })
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [expect.objectContaining({tab: SECOND_TAB})],
      unreachable: [],
    })
    expect(readText(await agent.callTool('list_tabs', {tab}))).toEqual({
      tabs: [expect.objectContaining({tab, state: 'closed'})],
    })
    expect(readText(await agent.callTool('list_tabs', {closed: true}))).toEqual({
      tabs: [expect.objectContaining({tab: SECOND_TAB}), expect.objectContaining({tab, state: 'closed'})],
      unreachable: [],
    })
    const closedTabs = await cli(['tools', 'tabs', '--closed'], {engine})
    expect(JSON.parse(closedTabs.stdout)).toEqual({
      ok: true,
      data: {
        tabs: [expect.objectContaining({tab: SECOND_TAB}), expect.objectContaining({tab, state: 'closed'})],
        unreachable: [],
      },
    })

    const otherServer = await createEngine({}, {home: engine.home})
    expect(otherServer.home).toBe(engine.home)
    expect(await agent.callTool('execute_typescript', {typescriptCode: 'return 1'})).toMatchObject({
      content: [{type: 'text', text: expect.stringMatching(/^more than one conciv dev server is running \(/)}],
      isError: true,
    })
  })

  test('an engine the hub cannot use is listed as unreachable and a call is refused with why: one that speaks a newer hub protocol, one too old to record an MCP address, one whose MCP address is off this machine, and one that never answers its MCP, which a listing and a tab lookup give up on; a tab call names every engine it could not ask, and with no engine at all says none runs; a call to an engine that refuses the connection is sent once more and then says so', async ({
    createEngine,
    hub,
  }) => {
    const engine = await createEngine({})
    const home = await prepareHome(engine.home)
    const [row] = withHomeDb(home, listEngines)
    if (row === undefined) throw new Error('the engine registered no row')
    const agent = await hub(engine.home)

    const tab = `tab_${crypto.randomUUID()}`
    const newer = `the engine speaks hub protocol ${HUB_PROTOCOL + 1} and this hub speaks ${HUB_PROTOCOL}; run \`npx @conciv/cli mcp connect claude\`, which installs the latest hub, then restart your agent`
    withHomeDb(home, (db) => registerEngine(db, {...row, hubProtocol: HUB_PROTOCOL + 1}))
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [],
      unreachable: [{root: row.root, error: newer}],
    })
    expect(await agent.callTool('discover_tools', {toolNames: ['shelf_label'], tab})).toMatchObject({
      content: [{type: 'text', text: cliErrors.TAB_LOOKUP_FAILED({tab, named: `${row.root} (${newer})`}).message}],
      isError: true,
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
    const stalled = createServer(() => undefined)
    stalled.listen(0, '127.0.0.1')
    await once(stalled, 'listening')
    const stalledAddress = z.object({port: z.number()}).parse(stalled.address())
    withHomeDb(home, (db) =>
      registerEngine(db, {
        ...row,
        hubProtocol: HUB_PROTOCOL,
        mcpUrl: `http://127.0.0.1:${stalledAddress.port}/api/mcp`,
      }),
    )
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [],
      unreachable: [{root: row.root, error: expect.any(String)}],
    })
    expect(await agent.callTool('discover_tools', {toolNames: ['shelf_label'], tab})).toMatchObject({
      content: [{type: 'text', text: expect.stringMatching(new RegExp(`^could not tell whether tab ${tab} is open`))}],
      isError: true,
    })
    stalled.closeAllConnections()
    stalled.close()
    await once(stalled, 'close')
    expect(await agent.callTool('execute_typescript', {typescriptCode: 'return 1'})).toMatchObject({
      content: [
        {
          type: 'text',
          text: expect.stringContaining(
            'its first attempt never reached the engine, so it was sent once more, and that failed too',
          ),
        },
      ],
      isError: true,
    })

    const nobody = tempDir('hub-empty-home-')
    expect(await (await hub(nobody)).callTool('discover_tools', {toolNames: ['shelf_label'], tab})).toMatchObject({
      content: [{type: 'text', text: cliErrors.NO_ENGINE_RUNNING({home: nobody}).message}],
      isError: true,
    })
  })
})
