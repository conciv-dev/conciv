import {describe} from 'vitest'
import {z} from 'zod'
import {test} from '../utils/engine-test.js'
import {devServerBridge} from '../utils/bundler-bridge.js'
import {pendingAsks} from '@conciv/types/permission-rows'
import {aiErrors, toolErrors} from '@conciv/errors'
import {createBrowserTabId, SessionId} from '@conciv/types/chat-types'
import {browserClient} from '@internal/engine-kit'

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

  test('the outside agent lists the tools of the engine without a session row being written, reads the tool description and catalog, lists every capability and discovers one, and a call that names neither tab nor session reaches a tool that needs no page; a direct tool acts in the tab it names, and only an open one, and its input is checked against its schema; a tool whose definition is invalid is left out of the list, and discover_tools and a call by its name answer its declared error', async ({
    createEngine,
    connect,
    openTab,
    mcpAgent,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/shelf'], hubAccess: 'open'})
    const widget = connect(engine)
    const before = await widget.sessions.list({includeHidden: true})
    const outside = engine.outside()

    const listed = (await (await mcpAgent(engine)).listTools()).tools.map((tool) => tool.name)
    expect(listed).toEqual(
      expect.arrayContaining(['execute_typescript', 'discover_tools', 'wait_jobs', 'list_tabs', 'shelf_reset']),
    )
    expect(listed).not.toContain('shelf_stamp_direct')
    const described = await outside.describe()
    expect(await widget.sessions.list({includeHidden: true})).toEqual(before)
    expect(described.execute).toMatch(
      /^Run TypeScript in a secure sandbox wired to this project\. Every capability is an async external_\* function; call discover_tools first for their typed signatures\./,
    )
    expect(described.execute).toContain('shelf_count')
    expect(described.execute).not.toContain('shelf_reset')
    expect(described.execute).not.toContain('shelf_stamp')
    expect(described.discover).toMatch(
      /^Return the full TypeScript signature, description and declared errors of named sandbox capabilities\./,
    )

    const discovered = await outside.discover(['shelf_count'])
    expect(discovered.isError).toBeUndefined()
    const discoveryReply = z.object({content: z.tuple([z.object({type: z.literal('text'), text: z.string()})])})
    const reply = discoveryReply.parse(discovered)
    const {
      tools: [detail],
    } = z
      .object({tools: z.tuple([z.object({description: z.string(), typeStub: z.string()})])})
      .parse(JSON.parse(reply.content[0].text))
    expect(detail.description).toBe('Count the books on a shelf')
    expect(detail.typeStub).toContain('declare function external_shelf_count(')
    expect(detail.typeStub).not.toContain(detail.description)
    const everyTool = discoveryReply.parse(await outside.discover([]))
    const {namespaces} = z
      .object({
        namespaces: z.array(
          z.object({name: z.string(), tools: z.array(z.object({name: z.string(), summary: z.string()}))}),
        ),
      })
      .parse(JSON.parse(everyTool.content[0].text))
    expect(namespaces).toEqual(
      expect.arrayContaining([
        {name: 'shelf_count', tools: [{name: 'shelf_count', summary: 'Count the books on a shelf'}]},
        {name: 'shelf_photo', tools: [{name: 'shelf_photo', summary: 'Take a photo of the shelf'}]},
        expect.objectContaining({
          name: 'server',
          tools: expect.arrayContaining([
            {name: 'server_resolve', summary: 'report where an import specifier resolves'},
          ]),
        }),
      ]),
    )
    expect(namespaces.flatMap((namespace) => namespace.tools.map((tool) => tool.name))).not.toContain('shelf_reset')
    expect(described.discover).toContain('Pass an empty toolNames to list every capability')

    const pageless = await outside.call('shelf_count', {shelf: 'poetry'})
    expect(pageless.isError).toBeUndefined()
    expect(pageless.content).toContainEqual(
      expect.objectContaining({type: 'text', text: expect.stringContaining('"count":3')}),
    )

    await openTab(engine)
    const hub = await mcpAgent(engine)
    const leftOut = (tool: string) =>
      `${toolErrors.DEFINITION_INVALID.code}: ${toolErrors.DEFINITION_INVALID({id: tool, reason: 'BigInt cannot be represented in JSON Schema'}).message}`
    const told = await hub.callTool({
      name: 'discover_tools',
      arguments: {toolNames: ['shelf_count', 'shelf_stamp'], session: engine.session.id},
    })
    expect(told).toEqual({
      content: [
        {type: 'text', text: expect.stringContaining('Count the books on a shelf')},
        {type: 'text', text: expect.stringContaining('"unavailable"')},
      ],
    })
    const [, unavailablePart] = z
      .object({content: z.tuple([z.unknown(), z.object({text: z.string()})])})
      .parse(told).content
    expect(JSON.parse(unavailablePart.text)).toEqual({
      unavailable: [{name: 'shelf_stamp', error: leftOut('shelf_stamp')}],
    })
    expect(
      await hub.callTool({name: 'shelf_stamp_direct', arguments: {session: engine.session.id, input: {}}}),
    ).toEqual({
      content: [{type: 'text', text: leftOut('shelf_stamp_direct')}],
      isError: true,
    })
    const stamped = await engine.outside({session: SessionId.parse(engine.session.id)}).call('shelf_stamp', {serial: 1})
    expect(stamped).toMatchObject({isError: true})
    expect(JSON.stringify(stamped)).toContain(JSON.stringify(leftOut('shelf_stamp')).slice(1, -1))
    expect(await hub.callTool({name: 'shelf_reset', arguments: {session: engine.session.id, input: {}}})).toEqual({
      content: [{type: 'text', text: '{"reset":true}'}],
    })
    expect(
      await hub.callTool({name: 'shelf_reset', arguments: {session: engine.session.id, input: {shelf: 'poetry'}}}),
    ).toEqual({
      content: [
        {
          type: 'text',
          text: 'Input validation error: Invalid arguments for tool shelf_reset: data/input/shelf must be integer',
        },
      ],
      isError: true,
    })
    const closed = createBrowserTabId()
    expect(await hub.callTool({name: 'shelf_reset', arguments: {tab: closed, input: {}}})).toEqual({
      content: [{type: 'text', text: `${aiErrors.TAB_NOT_OPEN.code}: ${aiErrors.TAB_NOT_OPEN({tab: closed}).message}`}],
      isError: true,
    })
  })

  test('a run that names neither tab nor session reaches a tool that needs no page, a tool that needs one refuses with the server and the address to open it at, and the listing names the server even with no page open', async ({
    createEngine,
    mcpAgent,
    expect,
  }) => {
    const engine = await createEngine(
      {plugins: ['./test/fixtures/plugins/toolbox'], hubAccess: 'open'},
      {devServer: devServerBridge({local: ['http://localhost:3000/'], network: []})},
    )
    const outside = engine.outside()

    expect(await outside.execute('return await external_measure({length: 2, unit: "cm"})')).toEqual(
      expect.objectContaining({
        content: [expect.objectContaining({type: 'text', text: expect.stringContaining('measured 2 cm')})],
      }),
    )

    const refused = await outside.call('measure_in_tab', {length: 2})
    expect(refused.isError).toBe(true)
    const refusalText = refused.content.map((part) => (part.type === 'text' ? part.text : '')).join('')
    expect(refusalText).toContain(engine.root)
    expect(refusalText).toContain('http://localhost:3000/')
    expect(refusalText).toContain('A tool that needs no page runs in this call already')

    const listed = await (await mcpAgent(engine)).callTool({name: 'list_tabs', arguments: {}})
    expect(listed.structuredContent).toEqual({
      tabs: [],
      server: {root: engine.root, address: 'http://localhost:3000/', pages: 0, unauthorized: 0},
    })
  })

  test('a run that names neither tab nor session is consented like a named one: the act waits for the card the user answers, in the session that run acts in', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/toolbox'], hubAccess: 'project'})
    const asked = await engine.event('permission.asked')

    const running = engine.outside().execute('return await external_measure({length: 3, unit: "cm"})')
    const card = z.object({sessionId: SessionId}).parse((await asked.arrived).data)
    expect(card.sessionId).not.toBe(engine.session.id)
    const widget = browserClient(engine.address.apiBase, {
      token: engine.address.token,
      session: () => card.sessionId,
    })
    const pending = pendingAsks((await widget.rpc.chat.hydrate({sessionId: card.sessionId})).messages)
    expect(pending).toHaveLength(1)

    for (const ask of pending)
      await widget.rpc.chat.permissionDecision({sessionId: card.sessionId, approvalId: ask.approvalId, reply: 'once'})

    expect(await running).toEqual(
      expect.objectContaining({
        content: [expect.objectContaining({type: 'text', text: expect.stringContaining('measured 3 cm')})],
      }),
    )
    widget.close()
  })

  test('a malformed session header is refused', async ({createEngine, expect}) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/shelf']})

    const refused = await fetch(`${engine.address.apiBase}/api/mcp?conciv_auth_token=${engine.address.token}`, {
      method: 'POST',
      headers: {'x-conciv-session-id': 'bad', 'content-type': 'application/json'},
      body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/list'}),
    })
    expect(refused.status).toBe(400)
    expect(await refused.json()).toEqual({message: 'invalid session id (must be ours)'})
  })
})

describe('an outside call running when the engine stops', () => {
  test('the call is answered with the engine-stopped error instead of waiting out its own timeout', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/slow-tool'], hubAccess: 'open'})
    const started = await engine.event('rpc.slow.started')
    const held = engine.outside({session: SessionId.parse(engine.session.id)}).call('hold_in_code')
    await started.arrived

    await engine.restart()

    const answered = await held
    expect(answered.isError).toBe(true)
    const text = answered.content.map((part) => (part.type === 'text' ? part.text : '')).join('')
    expect(JSON.parse(text)).toEqual({
      error: {message: aiErrors.ENGINE_STOPPED({name: 'execute_typescript'}).message},
    })
  })
})
