import {describe} from 'vitest'
import {z} from 'zod'
import {test} from '../utils/engine-test.js'
import {aiErrors, toolErrors} from '@conciv/errors'
import {CONCIV_SESSION_HEADER} from '@conciv/types/chat-types'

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

  test('the outside agent lists the tools of the engine without a session row being written, reads the tool description and catalog, lists every capability and discovers one, and a call with no tab fails with its declared code; a direct tool acts in the tab it names, and only an open one, and its input is checked against its schema; a tool whose definition is invalid is left out of the list, and discover_tools and a call by its name answer its declared error; a caller bound to the session that names its second tab runs an in-tab tool in that tab, and once that tab closes is told it closed but still reads its jobs', async ({
    createEngine,
    connect,
    openTab,
    mcpAgent,
    expect,
  }) => {
    const engine = await createEngine({
      plugins: ['./test/fixtures/plugins/shelf', './test/fixtures/plugins/toolbox'],
      hubAccess: 'open',
    })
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
    expect(discovered.content).toContainEqual(
      expect.objectContaining({type: 'text', text: expect.stringContaining('Count the books on a shelf')}),
    )
    const everyTool = z.object({content: z.tuple([z.object({text: z.string()})])}).parse(await outside.discover([]))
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

    const tab = await openTab(engine)
    const hub = await mcpAgent(engine)
    const leftOut = (tool: string) =>
      `${toolErrors.DEFINITION_INVALID.code}: ${toolErrors.DEFINITION_INVALID({id: tool, reason: 'BigInt cannot be represented in JSON Schema'}).message}`
    const told = await hub.callTool({
      name: 'discover_tools',
      arguments: {toolNames: ['shelf_count', 'shelf_stamp'], tab},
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
    expect(await hub.callTool({name: 'shelf_stamp_direct', arguments: {tab, input: {}}})).toEqual({
      content: [{type: 'text', text: leftOut('shelf_stamp_direct')}],
      isError: true,
    })
    const stamped = await engine.outside({tab}).call('shelf_stamp', {serial: 1})
    expect(stamped).toMatchObject({isError: true})
    expect(JSON.stringify(stamped)).toContain(JSON.stringify(leftOut('shelf_stamp')).slice(1, -1))
    expect(await hub.callTool({name: 'shelf_reset', arguments: {tab, input: {}}})).toEqual({
      content: [{type: 'text', text: '{"reset":true}'}],
    })
    expect(await hub.callTool({name: 'shelf_reset', arguments: {tab, input: {shelf: 'poetry'}}})).toEqual({
      content: [
        {
          type: 'text',
          text: 'Input validation error: Invalid arguments for tool shelf_reset: data/input/shelf must be integer',
        },
      ],
      isError: true,
    })
    const closed = `tab_${crypto.randomUUID()}`
    expect(await hub.callTool({name: 'shelf_reset', arguments: {tab: closed, input: {}}})).toEqual({
      content: [{type: 'text', text: `${aiErrors.TAB_NOT_OPEN.code}: ${aiErrors.TAB_NOT_OPEN({tab: closed}).message}`}],
      isError: true,
    })

    const SECOND_TAB = 'tab_00000000-0000-4000-8000-000000000002'
    const changes = (await widget.tabs.changes())[Symbol.asyncIterator]()
    await changes.next()
    const behind = new AbortController()
    const second = widget.tabs.open(
      {
        sessionId: engine.session.id,
        connectionId: 'widget-2',
        tab: {id: SECOND_TAB, url: 'http://localhost:5173/cart', title: 'Cart', focused: false, visible: false},
      },
      {signal: behind.signal},
    )
    await changes.next()
    await changes.return?.()
    const bound = await mcpAgent(engine, {[CONCIV_SESSION_HEADER]: engine.session.id})
    expect(
      await bound.callTool({name: 'measure_in_tab_direct', arguments: {tab: SECOND_TAB, input: {length: 1}}}),
    ).toEqual({content: [{type: 'text', text: JSON.stringify({tab: SECOND_TAB, input: {length: 1}})}]})
    behind.abort()
    await expect(second).rejects.toThrow()
    expect(
      await bound.callTool({name: 'measure_in_tab_direct', arguments: {tab: SECOND_TAB, input: {length: 1}}}),
    ).toEqual({
      content: [{type: 'text', text: `${aiErrors.TAB_CLOSED.code}: ${aiErrors.TAB_CLOSED({tab: SECOND_TAB}).message}`}],
      isError: true,
    })
    expect(await bound.callTool({name: 'wait_jobs', arguments: {tab: SECOND_TAB}})).toMatchObject({
      content: [{type: 'text', text: JSON.stringify({jobs: []})}],
    })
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
})
