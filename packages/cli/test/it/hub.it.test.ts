import {z} from 'zod'
import {join} from 'node:path'
import {once} from 'node:events'
import {realpathSync} from 'node:fs'
import {describe, expect} from 'vitest'
import {createRequire} from 'node:module'
import {makeRpcClient} from '@conciv/client'
import {createInterface} from 'node:readline'
import {type ChildProcess, spawn} from 'node:child_process'
import {createServer, type IncomingHttpHeaders} from 'node:http'

import {cli} from '../utils/cli.js'
import {test} from '../utils/hub-test.js'
import {aiErrors, cliErrors} from '@conciv/errors'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {ConcivConfig} from '@conciv/types/config-types'
import {ChatEventType} from '@conciv/types/chat-event-types'
import cliManifest from '../../package.json' with {type: 'json'}
import {browserClient, type Engine} from '@conciv/backend-test-utils'
import {BrowserTabId, CONCIV_SESSION_HEADER, createBrowserTabId} from '@conciv/types/chat-types'
import {pendingAsks, permissionActivity, PermissionRowContentSchema} from '@conciv/types/permission-rows'
import {HUB_PROTOCOL, listEngines, prepareHome, recordHubConnection, registerEngine, withHomeDb} from '@conciv/home'

describe('the hub', () => {
  const BROWSER_TAB = BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000001')
  const PRICING_TAB = BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000002')

  const SHELF_URL = 'http://localhost:5173/shelf'

  const CLAUDE_SESSION = '7c0d2f4e-5b1a-4c3d-9e8f-0a1b2c3d4e5f'

  const CODEX_SESSION = '019b2c3d-4e5f-7a6b-8c9d-0e1f2a3b4c5d'

  const OPENCODE_SESSION = 'ses_4f2a9c1b7e3dFqR8mN2pL6xK0v'

  const SHELF: ConcivConfig = {
    plugins: ['./test/fixtures/plugins/plant-shelf'],
    hubAccess: 'project',
    systemPrompt: 'Water plants before noon.',
  }

  const TextReplySchema = z.object({content: z.tuple([z.object({type: z.literal('text'), text: z.string()})])})

  const PageListingSchema = z.object({
    tabs: z.tuple([z.object({root: z.string()}).loose()]),
    servers: z.tuple([z.object({root: z.string()}).loose()]),
    unreachable: z.array(z.unknown()),
  })

  const onlyServer = (pages: number, unauthorized: number) => [
    expect.objectContaining({root: expect.any(String), address: null, pages, unauthorized}),
  ]

  const ServerListingSchema = z.object({servers: z.tuple([z.object({root: z.string()}).loose()])})

  const ToolCallSchema = z.object({method: z.literal('tools/call'), params: z.object({name: z.string()})})

  const HOP_BY_HOP: readonly string[] = ['host', 'connection', 'content-length', 'transfer-encoding']

  function parsedJson(text: string): unknown {
    try {
      return JSON.parse(text)
    } catch {
      return null
    }
  }

  function toolCalled(body: Buffer): string | null {
    return ToolCallSchema.safeParse(parsedJson(body.toString('utf8'))).data?.params.name ?? null
  }

  function passedHeaders(headers: IncomingHttpHeaders | Record<string, string>): Record<string, string> {
    return Object.fromEntries(
      Object.entries(headers).flatMap(([name, value]) =>
        value === undefined || HOP_BY_HOP.includes(name.toLowerCase())
          ? []
          : [[name, Array.isArray(value) ? value.join(', ') : value]],
      ),
    )
  }

  async function swallowsTheFirstProbe(target: string) {
    const forwarded: string[] = []
    const swallowed = {probe: false}
    const origin = new URL(target).origin
    const proxy = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        const body = Buffer.concat(chunks)
        const called = toolCalled(body)
        if (called === 'list_tabs' && !swallowed.probe) {
          swallowed.probe = true
          return
        }
        if (called !== null) forwarded.push(called)
        void fetch(new URL(req.url ?? '/', origin), {
          method: req.method,
          headers: passedHeaders(req.headers),
          ...(body.length > 0 ? {body} : {}),
        })
          .then(async (answer) => {
            res.writeHead(answer.status, passedHeaders(Object.fromEntries(answer.headers)))
            const reader = answer.body?.getReader()
            const pump = async (): Promise<void> => {
              const read = await reader?.read()
              if (read === undefined || read.done) return
              res.write(read.value)
              return pump()
            }
            await pump()
            res.end()
          })
          .catch(() => res.destroy())
      })
    })
    proxy.listen(0, '127.0.0.1')
    await once(proxy, 'listening')
    const proxied = new URL(target)
    proxied.host = `127.0.0.1:${z.object({port: z.number()}).parse(proxy.address()).port}`
    return {
      mcpUrl: proxied.href,
      forwarded: () => [...forwarded],
      close: async () => {
        proxy.closeAllConnections()
        proxy.close()
        await once(proxy, 'close')
      },
    }
  }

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
    const {sessionId: session} = await widget.sessions.create()
    await widget.sessions.rename({sessionId: session, title: 'Plant shelf'})
    const tabWidget = makeRpcClient(engine.address.apiBase, {
      token: engine.address.token,
      headers: {[CONCIV_SESSION_HEADER]: session},
    })
    const openWidget = async () => {
      const changes = (await widget.tabs.changes())[Symbol.asyncIterator]()
      await changes.next()
      const socket = browserClient(engine.address.apiBase, {
        token: engine.address.token,
        page: () => ({id: BROWSER_TAB, url: SHELF_URL, title: 'Plant shelf', focused: true, visible: true}),
      })
      await changes.next()
      await changes.return?.()
      return async () => {
        socket.close()
      }
    }
    const allowed = async <Answer>(call: () => Promise<Answer>): Promise<Answer> => {
      const asked = await engine.event('permission.asked')
      const answer = call()
      await asked.arrived
      const [ask] = pendingAsks((await widget.chat.hydrate({sessionId: session})).messages)
      await tabWidget.chat.permissionDecision({
        sessionId: session,
        approvalId: z.string().parse(ask?.approvalId),
        reply: 'always',
      })
      return answer
    }
    const approve = async <Answer>(call: () => Promise<Answer>): Promise<Answer> => {
      const asked = await engine.event('permission.asked')
      const answer = call()
      await asked.arrived
      const {sessions} = await widget.sessions.list({includeHidden: true})
      for (const listed of sessions) {
        const [ask] = pendingAsks((await widget.chat.hydrate({sessionId: listed.id})).messages)
        if (ask === undefined) continue
        const client = makeRpcClient(engine.address.apiBase, {
          token: engine.address.token,
          headers: {[CONCIV_SESSION_HEADER]: listed.id},
        })
        await client.chat.permissionDecision({sessionId: listed.id, approvalId: ask.approvalId, reply: 'always'})
      }
      return answer
    }
    const watchCards = async () => {
      const events = (await widget.chat.events({sessionId: session}))[Symbol.asyncIterator]()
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
    return {widget, session, openWidget, allowed, approve, watchCards}
  }

  test("an outside agent lists the open tabs with the project's instructions and a page still waiting for its login code, as conciv tools tabs does, runs a script on one once the user allows it even though its Claude session id came with it, runs one outside any tab in its own agent session, acts in every tab id the listing printed with discover_tools and execute_typescript and the script runs in that very page, is told a tab no engine has open is not open and which ids are, and reads a script still running after 10 s with wait_jobs; an agent that cancels its call while the Allow card waits takes the card away, and a disconnected agent is told so", async ({
    createEngine,
    hub,
    rawHub,
  }) => {
    const engine = await createEngine(SHELF, {clock: 'test'})
    const {widget, session, openWidget, allowed, approve, watchCards} = await openShelf(engine)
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

    const listed = PageListingSchema.parse(readText(await agent.callTool('list_tabs', {})))
    expect(listed).toEqual({
      tabs: [
        expect.objectContaining({
          tab: BROWSER_TAB,
          root: expect.any(String),
          href: SHELF_URL,
          pageTitle: 'Plant shelf',
          state: 'visible',
          instructions: 'Water plants before noon.',
        }),
      ],
      servers: onlyServer(1, 0),
      unreachable: [],
    })
    expect(realpathSync(listed.tabs[0].root)).toBe(engine.root)
    expect(realpathSync(listed.servers[0].root)).toBe(engine.root)
    const unpaired = browserClient(new URL(engine.address.apiBase).origin, {
      page: () => ({
        id: PRICING_TAB,
        url: 'http://localhost:5173/pricing',
        title: 'Pricing',
        focused: false,
        visible: true,
      }),
    })
    await expect(unpaired.rpc.sessions.list({})).rejects.toThrow('this connection is not trusted')
    const unauthorized = expect.objectContaining({
      href: 'http://localhost:5173/pricing',
      pageTitle: 'Pricing',
      state: 'unauthorized',
      authorize: expect.stringContaining('the 6-digit code printed in the terminal running the dev server'),
    })
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [expect.objectContaining({tab: BROWSER_TAB, href: SHELF_URL, state: 'visible'}), unauthorized],
      servers: onlyServer(1, 1),
      unreachable: [],
    })
    const toolsTabs = await cli(['tools', 'tabs'], {engine})
    expect(JSON.parse(toolsTabs.stdout)).toEqual({
      ok: true,
      data: {
        tabs: [expect.objectContaining({tab: BROWSER_TAB, href: SHELF_URL, state: 'visible'}), unauthorized],
        servers: onlyServer(1, 1),
        unreachable: [],
      },
    })
    unpaired.close()

    expect(
      readText(await allowed(() => agent.callTool('execute_typescript', {typescriptCode: "return 'fern'", session}))),
    ).toEqual({result: 'fern', logs: []})
    expect(readText(await agent.callTool('execute_typescript', {typescriptCode: "return 'outside'"}))).toEqual({
      result: 'outside',
      logs: [],
    })
    expect((await widget.sessions.list({includeHidden: true})).sessions).toContainEqual(
      expect.objectContaining({native: expect.objectContaining({nativeId: CLAUDE_SESSION})}),
    )
    const pricing = browserClient(engine.address.apiBase, {
      token: engine.address.token,
      page: () => ({
        id: PRICING_TAB,
        url: 'http://localhost:5173/pricing',
        title: 'Pricing',
        focused: false,
        visible: false,
      }),
    })
    await expect
      .poll(async () => (await widget.tabs.list({})).tabs.map((open) => open.id))
      .toEqual([BROWSER_TAB, PRICING_TAB])
    const TabsSchema = z.object({tabs: z.array(z.object({tab: BrowserTabId}).loose())})
    const listedTabs = TabsSchema.parse(readText(await agent.callTool('list_tabs', {}))).tabs.map((row) => row.tab)
    expect(listedTabs).toEqual([BROWSER_TAB, PRICING_TAB])
    const actsIn = async (tab: BrowserTabId) => {
      const discovered = await approve(() => agent.callTool('discover_tools', {toolNames: ['shelf_caller'], tab}))
      expect(TextReplySchema.parse(discovered).content[0].text).toContain('shelf_caller')
      return readText(
        await agent.callTool('execute_typescript', {typescriptCode: 'return await external_shelf_caller({})', tab}),
      )
    }
    for (const tab of listedTabs) expect(await actsIn(tab)).toEqual({result: {origin: 'hub', tab}, logs: []})

    const closed = createBrowserTabId()
    expect(await agent.callTool('discover_tools', {toolNames: ['shelf_label'], tab: closed})).toMatchObject({
      content: [
        {
          type: 'text',
          text: `${cliErrors.HUB_TAB_NOT_OPEN({tab: closed, open: `${BROWSER_TAB}, ${PRICING_TAB}`}).message}\nfix: ${cliErrors.HUB_TAB_NOT_OPEN.fix}`,
        },
      ],
      isError: true,
    })
    pricing.close()

    const gemini = await hub(engine.home, 'gemini-cli')
    const geminiCardSettled = await watchCards()
    const asked = await engine.event('permission.asked')
    const cancel = new AbortController()
    const cancelled = gemini.callTool('discover_tools', {toolNames: ['shelf_label'], session}, {signal: cancel.signal})
    await asked.arrived
    expect(pendingAsks((await widget.chat.hydrate({sessionId: session})).messages)).toHaveLength(1)
    cancel.abort()
    await expect(cancelled).rejects.toThrow()
    await geminiCardSettled()
    expect(pendingAsks((await widget.chat.hydrate({sessionId: session})).messages)).toEqual([])

    const opencode = await hub(engine.home, 'opencode')
    const disconnected = expect.stringContaining('is disconnected from conciv')
    expect(readText(await opencode.callTool('list_tabs', {}))).toEqual({
      tabs: [],
      servers: [],
      unreachable: [{root: expect.any(String), error: disconnected}],
    })
    expect(await opencode.callTool('discover_tools', {toolNames: ['shelf_label'], session})).toMatchObject({
      content: [{type: 'text', text: disconnected}],
      isError: true,
    })

    const handedOff = readText(
      await engine.clock.advance(
        agent.callTool('execute_typescript', {
          typescriptCode: "return await external_shelf_water({plant: 'fern'})",
          session,
        }),
      ),
    )
    const {result} = z.object({result: z.object({job: z.string()})}).parse(handedOff)
    expect(handedOff).toEqual({
      result: {job: result.job, status: 'running', wait: {tool: 'wait_jobs', input: {jobs: [result.job], session}}},
      logs: [],
    })
    await expect(engine.rpc.call('plant-shelf', 'watered', {plant: 'fern'})).resolves.toEqual({plant: 'fern', told: 1})

    expect(readText(await agent.callTool('wait_jobs', {jobs: [result.job], session}))).toEqual({
      jobs: [{job: result.job, status: 'completed', output: expect.stringContaining('fern is watered')}],
    })
  })

  test('list_tabs names a dev server it reached whether or not a page of it is open: with none open it answers no tabs, that server holding no page and no address to open it at, and what to do about it, and with the page open it still names the server and counts the page', async ({
    createEngine,
    hub,
  }) => {
    const engine = await createEngine(SHELF)
    const {openWidget} = await openShelf(engine)
    const agent = await hub(engine.home, 'claude')

    const pageless = readText(await agent.callTool('list_tabs', {}))
    expect(pageless).toEqual({
      tabs: [],
      servers: [{root: expect.any(String), address: null, pages: 0, unauthorized: 0}],
      unreachable: [],
      guidance: aiErrors.NO_PAGE_OPEN.fix,
    })
    expect(realpathSync(ServerListingSchema.parse(pageless).servers[0].root)).toBe(engine.root)

    await openWidget()
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [expect.objectContaining({tab: BROWSER_TAB, href: SHELF_URL, state: 'visible'})],
      servers: onlyServer(1, 0),
      unreachable: [],
    })
  })

  test('a background job an outside agent starts is its own: wait_jobs returns it to that agent alone and never to the chat, even after the widget tab closed, and still answers it after the engine restarts; a spec 2025 agent with no session still gets its answers (nothing can expire while it idles); and a call with no tab is refused once two dev servers run', async ({
    createEngine,
    hub,
    rawHub,
  }) => {
    const engine = await createEngine(SHELF, {clock: 'test'})
    const {widget, session, openWidget, allowed, approve, watchCards} = await openShelf(engine)
    const closeFirst = await openWidget()
    const agent = await hub(engine.home, 'claude')
    const waterLater = (plant: string) =>
      agent.callTool('execute_typescript', {
        typescriptCode: `return await external_shelf_water_later({plant: '${plant}'})`,
        session,
      })
    expect(readText(await allowed(() => waterLater('ivy')))).toEqual({result: {plant: 'ivy', watering: true}, logs: []})
    await expect(engine.rpc.call('plant-shelf', 'watered', {plant: 'ivy'})).resolves.toEqual({plant: 'ivy', told: 1})
    await closeFirst()
    const codex = await hub(engine.home, 'codex')
    expect(readText(await codex.callTool('wait_jobs', {session}))).toEqual({jobs: []})
    expect(readText(await agent.callTool('wait_jobs', {session}))).toEqual({
      jobs: [{job: expect.any(String), status: 'completed', output: 'ivy is watered'}],
    })
    expect(JSON.stringify((await widget.chat.hydrate({sessionId: session})).messages)).not.toContain('ivy is watered')

    const closeReopened = await openWidget()
    expect(readText(await waterLater('moss'))).toEqual({result: {plant: 'moss', watering: true}, logs: []})
    await closeReopened()
    await engine.restart()
    await openWidget()
    expect(readText(await agent.callTool('wait_jobs', {session}))).toEqual({
      jobs: [{job: expect.any(String), status: 'cancelled', error: 'Interrupted by server restart.'}],
    })

    const uninitialized = rawHub(engine.home)
    expect(readText(await uninitialized.request('tools/call', {name: 'list_tabs', arguments: {}}))).toEqual({
      tabs: [expect.objectContaining({tab: BROWSER_TAB, href: SHELF_URL, pageTitle: 'Plant shelf', state: 'visible'})],
      servers: onlyServer(1, 0),
      unreachable: [],
    })
    expect(uninitialized.heard()).toEqual([
      {
        jsonrpc: '2.0',
        id: 1,
        result: {
          content: [{type: 'text', text: expect.any(String)}],
          structuredContent: {
            tabs: [
              expect.objectContaining({
                tab: BROWSER_TAB,
                href: SHELF_URL,
                pageTitle: 'Plant shelf',
                state: 'visible',
              }),
            ],
            servers: onlyServer(1, 0),
            unreachable: [],
          },
        },
      },
    ])

    const serverInfo = {name: 'conciv', version: cliManifest.version}
    const fixedLists = {tools: {listChanged: false}}
    const instructions = expect.stringMatching(
      /^Use these conciv tools to see and drive the running app: [^.]*conciv browser tabs[\s\S]*list_tabs first[\s\S]*discover_tools[\s\S]*execute_typescript[\s\S]*wait_jobs/,
    )
    const noSuchTool = {
      content: [
        {
          type: 'text',
          text: `${cliErrors.HUB_TOOL_UNKNOWN({name: 'no_such_tool'}).message}\nfix: ${cliErrors.HUB_TOOL_UNKNOWN.fix}`,
        },
      ],
      isError: true,
    }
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
      params: {name: 'discover_tools', arguments: {toolNames: ['shelf_label'], session}},
    })
    await rawAsked.arrived
    expect(pendingAsks((await widget.chat.hydrate({sessionId: session})).messages)).toHaveLength(1)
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
      structuredContent: {
        tabs: [
          expect.objectContaining({tab: BROWSER_TAB, href: SHELF_URL, pageTitle: 'Plant shelf', state: 'visible'}),
        ],
        servers: onlyServer(1, 0),
        unreachable: [],
      },
    })
    expect(v2026.heard()).toMatchObject([
      {id: 1, result: {}},
      {id: 2, error: {}},
      {id: 3, error: {}},
      {id: 4, result: {}},
      {id: 5, result: {}},
    ])

    const otherServer = await createEngine({}, {home: engine.home})
    expect(otherServer.home).toBe(engine.home)
    expect(await agent.callTool('execute_typescript', {typescriptCode: 'return 1'})).toMatchObject({
      content: [{type: 'text', text: expect.stringMatching(/^more than one conciv dev server is running \(/)}],
      isError: true,
    })
    expect(
      readText(
        await approve(() =>
          agent.callTool('execute_typescript', {
            typescriptCode: 'return await external_shelf_caller({})',
            tab: BROWSER_TAB,
          }),
        ),
      ),
    ).toEqual({result: {origin: 'hub', tab: BROWSER_TAB}, logs: []})
  })

  test('an engine the hub cannot use is listed as unreachable and a call is refused with why: one that speaks a newer hub protocol, one too old to record an MCP address, one whose MCP address is off this machine, and one that never answers its MCP, which a listing and a tab lookup give up on; a tab call names every engine it could not ask, and with no engine at all says none runs; a call to an engine that refuses the connection is sent once more and then says so; a refusal naming an engine it could not ask says the call was never sent, and an engine that misses one liveness ask is asked again so the call behind that ask still reaches it', async ({
    createEngine,
    hub,
  }) => {
    const engine = await createEngine({})
    const home = await prepareHome(engine.home)
    const [row] = withHomeDb(home, listEngines)
    if (row === undefined) throw new Error('the engine registered no row')
    const agent = await hub(engine.home)

    const {sessionId: session} = await makeRpcClient(engine.address.apiBase, {
      token: engine.address.token,
    }).sessions.create()
    const newer = `the engine speaks hub protocol ${HUB_PROTOCOL + 1} and this hub speaks ${HUB_PROTOCOL}; run \`npx @conciv/cli mcp connect claude\`, which installs the latest hub, then restart your agent`
    withHomeDb(home, (db) => registerEngine(db, {...row, hubProtocol: HUB_PROTOCOL + 1}))
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [],
      servers: [],
      unreachable: [{root: row.root, error: newer}],
    })
    expect(await agent.callTool('discover_tools', {toolNames: ['shelf_label'], session})).toMatchObject({
      content: [
        {
          type: 'text',
          text: `${cliErrors.TAB_LOOKUP_FAILED({tab: session, named: `${row.root} (${newer})`}).message}\nfix: ${cliErrors.TAB_LOOKUP_FAILED.fix}`,
        },
      ],
      isError: true,
    })

    withHomeDb(home, (db) => registerEngine(db, {...row, hubProtocol: HUB_PROTOCOL, mcpUrl: null}))
    expect(readText(await agent.callTool('list_tabs', {}))).toEqual({
      tabs: [],
      servers: [],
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
      servers: [],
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
      servers: [],
      unreachable: [{root: row.root, error: expect.any(String)}],
    })
    const unread = await agent.callTool('discover_tools', {toolNames: ['shelf_label'], session})
    expect(unread).toMatchObject({
      content: [
        {type: 'text', text: expect.stringMatching(new RegExp(`^could not tell whether tab ${session} is open`))},
      ],
      isError: true,
    })
    expect(TextReplySchema.parse(unread).content[0].text).toContain(row.root)
    expect(TextReplySchema.parse(unread).content[0].text).not.toContain('open now')
    expect(TextReplySchema.parse(unread).content[0].text).toContain('The call was not sent to any engine')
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

    const engineMcp = row.mcpUrl
    if (engineMcp === null) throw new Error('the engine registered no MCP address')
    const slow = await swallowsTheFirstProbe(engineMcp)
    withHomeDb(home, (db) => {
      registerEngine(db, {...row, hubProtocol: HUB_PROTOCOL, mcpUrl: slow.mcpUrl})
      recordHubConnection(db, 'claude', Date.now())
    })
    const waited = await agent.callTool('wait_jobs', {jobs: [], session})
    expect(slow.forwarded()).toContain('wait_jobs')
    expect(TextReplySchema.parse(waited).content[0].text).not.toContain('could not tell whether tab')
    await slow.close()

    const nobody = tempDir('hub-empty-home-')
    expect(await (await hub(nobody)).callTool('discover_tools', {toolNames: ['shelf_label'], session})).toMatchObject({
      content: [{type: 'text', text: cliErrors.NO_ENGINE_RUNNING({home: nobody}).message}],
      isError: true,
    })
  })

  describe('each outside agent in its own session', () => {
    test('a Codex call and an opencode call each run in the session of the id their call carries, two different sessions, and an agent whose calls carry no id keeps one session across them', async ({
      createEngine,
      hub,
    }) => {
      const engine = await createEngine({})
      withHomeDb(await prepareHome(engine.home), (db) => {
        recordHubConnection(db, 'codex', Date.now())
        recordHubConnection(db, 'opencode', Date.now())
      })
      const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
      const ownScript = {typescriptCode: "return 'own'"}
      const ownReply = {result: 'own', logs: []}
      const codex = await hub(engine.home, 'codex')
      const codexTurn = {'x-codex-turn-metadata': {session_id: CODEX_SESSION, turn_id: 'turn-1'}}
      expect(readText(await codex.callTool('execute_typescript', ownScript, {meta: codexTurn}))).toEqual(ownReply)
      const opencode = await hub(engine.home, 'opencode')
      const opencodeCall = {meta: {'ai.opencode/sessionID': OPENCODE_SESSION}}
      expect(readText(await opencode.callTool('execute_typescript', ownScript, opencodeCall))).toEqual(ownReply)
      const listedSessions = async () => (await widget.sessions.list({includeHidden: true})).sessions
      const nativeRow = async (nativeId: string) =>
        (await listedSessions()).find((listed) => listed.native?.nativeId === nativeId)?.id
      const codexRow = await nativeRow(CODEX_SESSION)
      const opencodeRow = await nativeRow(OPENCODE_SESSION)
      expect([codexRow, opencodeRow]).toEqual([expect.any(String), expect.any(String)])
      expect(codexRow).not.toBe(opencodeRow)

      const quiet = await hub(engine.home, 'codex')
      const before = (await listedSessions()).map((listed) => listed.id)
      expect(readText(await quiet.callTool('execute_typescript', ownScript))).toEqual(ownReply)
      const afterFirst = (await listedSessions()).map((listed) => listed.id)
      expect(afterFirst).toHaveLength(before.length + 1)
      expect(readText(await quiet.callTool('execute_typescript', ownScript))).toEqual(ownReply)
      expect((await listedSessions()).map((listed) => listed.id)).toEqual(afterFirst)
    })
  })

  describe('a hub whose agent is gone', () => {
    const PidsSchema = z.object({hub: z.number(), sibling: z.number()})

    const running = (pid: number): boolean => {
      try {
        process.kill(pid, 0)
        return true
      } catch {
        return false
      }
    }

    const OpeningReplySchema = z.object({jsonrpc: z.literal('2.0'), id: z.literal(1), result: z.unknown()})

    const died = async (child: ChildProcess, what: string): Promise<never> => {
      await once(child, 'exit')
      throw new Error(`${what} exited with code ${String(child.exitCode)} before it was ready`)
    }

    const opening = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {protocolVersion: '2025-11-25', capabilities: {}, clientInfo: {name: 'orphan-check', version: '1'}},
    }

    test('exits when the agent can no longer read its answers, its stdin still open and its parent alive, and exits when the agent that started it is killed outright, even though a sibling process still holds the write end of its stdin so no end of input ever arrives', async () => {
      const home = tempDir('hub-orphan-')
      const bin = createRequire(import.meta.url).resolve('@conciv/cli/bin')
      const unread = spawn(process.execPath, [bin, 'mcp', 'serve', '--agent', 'claude'], {
        env: {CONCIV_HOME: home, HOME: home, PATH: process.env.PATH ?? ''},
        stdio: ['pipe', 'pipe', 'inherit'],
      })
      try {
        const lines = createInterface({input: unread.stdout})
        unread.stdin.write(`${JSON.stringify(opening)}\n`)
        const [answer] = await Promise.race([once(lines, 'line'), died(unread, 'the hub')])
        OpeningReplySchema.parse(JSON.parse(z.string().parse(answer)))
        lines.close()
        unread.stdout.destroy()
        unread.stdin.write(`${JSON.stringify({jsonrpc: '2.0', id: 2, method: 'ping', params: {}})}\n`)
        await once(unread, 'exit')
        expect(unread.exitCode).toBe(0)
      } finally {
        unread.kill('SIGKILL')
      }

      const agent = spawn(process.execPath, [join(import.meta.dirname, '../fixtures/orphan-hub.js'), bin, home], {
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      const announced = new Promise<string>((resolve) => {
        agent.stdout.setEncoding('utf8').once('data', resolve)
      })
      const pids = PidsSchema.parse(
        JSON.parse(await Promise.race([announced, died(agent, 'the agent that starts the hub')])),
      )
      try {
        expect(running(pids.hub)).toBe(true)
        process.kill(z.number().parse(agent.pid), 'SIGKILL')
        await once(agent, 'exit')
        await expect.poll(() => running(pids.hub)).toBe(false)
      } finally {
        if (running(pids.hub)) process.kill(pids.hub, 'SIGKILL')
        if (running(pids.sibling)) process.kill(pids.sibling, 'SIGKILL')
      }
    })
  })
})
