import {describe} from 'vitest'
import {makeRpcClient} from '@conciv/client'
import {browserClient} from '@internal/engine-kit'
import {ChatEventType, type ChatEvent} from '@conciv/types/chat-event-types'
import {
  BrowserTabId,
  CONCIV_BROWSER_TAB_HEADER,
  CONCIV_CLIENT_HEADER,
  CONCIV_ORIGIN_HEADER,
  CONCIV_SESSION_HEADER,
  SessionId,
} from '@conciv/types/chat-types'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'

describe.concurrent('plugin tools', () => {
  test.for([
    {input: {length: 'two', unit: 'cm'}, field: 'length'},
    {input: {length: 2, unit: 'mm'}, field: 'unit'},
  ])('a call with input $input fails and names the field $field', async ({input, field}, {createEngine, expect}) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/toolbox']})

    const failure = await engine.session.tool('measure').failure(input)

    expect(JSON.parse(failure.message)).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({
          message: expect.stringContaining(`Invalid arguments for tool "measure":\n- ${field}: `),
        }),
      }),
    )
  })

  test('a tool with an invalid name or the reserved name execute is refused at load and the other tools still answer; a tool that runs in a browser tab is offered with tabId, refused with no tab open, runs in a visible tab first or in the tab named, refuses a malformed or unknown tab id, and never sees tabId', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/toolbox']})
    await engine.reply(TestLLM.text('Ready'))

    expect(await engine.session.tool('measure').call({length: 2, unit: 'in'})).toEqual({text: 'measured 2 in'})
    await engine.session.send('What can you call?')

    const offered = (await engine.requests())[0]?.tools
    expect(offered).toEqual(expect.arrayContaining([expect.objectContaining({name: 'measure_direct'})]))
    expect(offered).toEqual(
      expect.not.arrayContaining([
        expect.objectContaining({name: 'bad-name'}),
        expect.objectContaining({name: 'execute'}),
      ]),
    )
    expect(offered?.find((tool) => tool.name === 'measure_in_tab_direct')?.inputSchema).toMatchObject({
      properties: {
        length: {type: 'number'},
        tabId: {type: 'string', description: expect.stringContaining('A tab id from browser_tabs.list.')},
      },
      required: ['length'],
      maxProperties: 2,
    })

    const measure = engine.session.tool('measure_in_tab_direct')
    const coded = engine.session.tool('measure_in_tab')
    expect((await measure.failure({length: 2})).message).toContain(
      'No browser tab is open. Ask the user to open the page with the conciv panel',
    )
    const VISIBLE = 'tab_00000000-0000-4000-8000-000000000001'
    const HIDDEN = 'tab_00000000-0000-4000-8000-000000000002'
    const UNKNOWN = 'tab_00000000-0000-4000-8000-000000000003'
    const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const tabsGone = new AbortController()
    const held: Promise<unknown>[] = []
    const open = async (id: string, visible: boolean) => {
      const opened = await engine.event('tab.opened', {data: {tabId: id}})
      const holding = widget.tabs.open(
        {
          connectionId: `connection-${id}`,
          tab: {id, url: `http://localhost:5173/${id}`, title: 'Plant shelf', focused: true, visible},
        },
        {signal: tabsGone.signal},
      )
      held.push(holding)
      await Promise.race([
        opened.arrived,
        holding.then((outcome) => {
          throw new Error(`The tab ${id} ended ${String(outcome)} before it opened`)
        }),
      ])
    }
    await open(VISIBLE, true)
    await open(HIDDEN, false)

    expect(await engine.session.tool('browser_tabs_list').call({})).toMatchObject({
      tabs: [
        {id: VISIBLE, visible: true},
        {id: HIDDEN, visible: false},
      ],
    })
    expect(await measure.call({length: 2})).toEqual({tab: VISIBLE, input: {length: 2}})
    expect(await measure.call({length: 3, tabId: HIDDEN})).toEqual({tab: HIDDEN, input: {length: 3}})
    expect(JSON.parse((await coded.failure({length: 4, tabId: 'e12'})).message)).toEqual(
      expect.objectContaining({
        error: expect.objectContaining({
          message: expect.stringContaining('Invalid arguments for tool "measure_in_tab":\n- tabId: '),
        }),
      }),
    )
    expect(await coded.call({length: 5})).toEqual({tab: VISIBLE, input: {length: 5}})
    expect((await measure.failure({length: 4, tabId: 'e12'})).message).toContain(
      'Invalid arguments for tool measure_in_tab_direct: data/input/tabId must match pattern',
    )
    expect((await measure.failure({length: 4, tabId: UNKNOWN})).message).toContain(
      `The browser tab ${UNKNOWN} is not open. Call browser_tabs.list`,
    )
    tabsGone.abort()
    await Promise.all(
      held.map((holding) =>
        holding.catch((error: unknown) => {
          if (error !== tabsGone.signal.reason) throw error
        }),
      ),
    )
  })

  test('a page whose panel never opened is listed by its tab id and an outside agent drives it by that id in its own session and in a session it names, an outside rpc call that names no session lands in that page as the hub client it names and stays out of the chat; a chat turn drives the page it was sent from, an rpc tool call that names the page in its input lands in that page, an outside call that claims a page with the tab header is refused, a chat turn sent from no page runs a page tool the session denies on the page its input names, and a malformed tab header is refused', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({
      plugins: ['./test/fixtures/plugins/toolbox'],
      hubAccess: 'open',
      permissions: [{action: 'measure_in_tab_direct', resource: '*', effect: 'deny'}],
    })
    await engine.reply(TestLLM.text('Ready'))
    await engine.session.send('Hello')
    const page = BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000004')
    const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const pageGone = new AbortController()
    const holding = widget.tabs.open(
      {
        connectionId: 'never-opened',
        tab: {id: page, url: 'http://localhost:5173/shelf', title: 'Plant shelf', focused: true, visible: true},
      },
      {signal: pageGone.signal},
    )

    await expect
      .poll(() => engine.outside().tabs())
      .toContainEqual(
        expect.objectContaining({
          tab: page,
          href: 'http://localhost:5173/shelf',
          pageTitle: 'Plant shelf',
          state: 'visible',
        }),
      )
    expect((await engine.outside().tabs()).find((row) => row.tab === page)).not.toHaveProperty('session')

    const own = await engine.outside({tab: page}).call('measure_in_tab', {length: 2})
    expect(own.isError).toBeUndefined()
    expect(JSON.stringify(own)).toContain(page)
    const terminal = makeRpcClient(engine.address.apiBase, {
      token: engine.address.token,
      headers: {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: 'terminal'},
    })
    const reading = new AbortController()
    const acting = (await widget.event.subscribe({types: ['tab.acting']}, {signal: reading.signal}))[
      Symbol.asyncIterator
    ]()
    expect((await acting.next()).value).toMatchObject({type: 'server.connected'})
    expect(await terminal.registry.invoke({name: 'measure_in_tab', input: {length: 6}, tabId: page})).toEqual({
      tab: page,
      input: {length: 6},
    })
    expect((await acting.next()).value).toMatchObject({
      type: 'tab.acting',
      data: {tabId: page, origin: 'hub', client: 'terminal', phase: 'started'},
    })
    reading.abort()

    const claiming = makeRpcClient(engine.address.apiBase, {
      token: engine.address.token,
      headers: {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: 'terminal', [CONCIV_BROWSER_TAB_HEADER]: page},
    })
    await expect(claiming.registry.invoke({name: 'measure_in_tab', input: {length: 6}})).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: expect.stringContaining("name the page to act on as the call's tabId input"),
    })
    await expect(
      claiming.registry.invoke({name: 'measure_in_tab', input: {length: 6}, tabId: page}),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: expect.stringContaining("name the page to act on as the call's tabId input"),
    })
    expect(JSON.stringify((await widget.chat.hydrate({sessionId: engine.session.id})).messages)).not.toContain(page)

    const named = await engine
      .outside({tab: page, session: SessionId.parse(engine.session.id)})
      .call('measure_in_tab', {length: 3})
    expect(named.isError).toBeUndefined()
    expect(JSON.stringify(named)).toContain(page)
    expect(JSON.stringify((await widget.chat.hydrate({sessionId: engine.session.id})).messages)).toContain(page)

    const shelfPage = BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000005')
    const shelf = {
      id: shelfPage,
      url: 'http://localhost:5173/shelf',
      title: 'Plant shelf',
      focused: true,
      visible: true,
    }
    const shown = [widget.tabs.open({connectionId: 'shelf-chat', tab: shelf}, {signal: pageGone.signal})]
    await expect.poll(() => widget.tabs.list({tabId: shelfPage})).toMatchObject({tabs: [{id: shelfPage}]})
    const fromPage = browserClient(engine.address.apiBase, {
      token: engine.address.token,
      session: () => engine.session.id,
      tab: () => shelfPage,
    })

    const held = await engine.gate()
    await engine.reply(TestLLM.toolCall('m1', 'measure_in_tab_direct', {length: 3}), TestLLM.text('Measured'))
    const turn = await fromPage.rpc.chat.send({
      sessionId: engine.session.id,
      runId: 'run-from-page',
      messages: [{id: 'message-from-page', role: 'user', content: 'Measure the shelf'}],
    })
    await held.release()
    const replied: ChatEvent[] = []
    for await (const event of turn) replied.push(event)
    expect(replied).toContainEqual(
      expect.objectContaining({type: ChatEventType.TOOL_CALL_RESULT, content: expect.stringContaining(shelfPage)}),
    )

    expect(await fromPage.rpc.registry.invoke({name: 'measure_in_tab', input: {length: 4}})).toEqual({
      tab: shelfPage,
      input: {length: 4},
    })

    await engine.reply(
      TestLLM.toolCall('m2', 'measure_in_tab_direct', {length: 7, tabId: page}),
      TestLLM.text('Measured the shelf'),
    )
    await engine.session.send('Measure the shelf page')
    expect((await engine.requests()).at(-1)?.messages).toContainEqual(
      expect.objectContaining({role: 'tool', toolCallId: 'm2', content: expect.stringContaining(page)}),
    )

    const malformed = makeRpcClient(engine.address.apiBase, {
      token: engine.address.token,
      headers: {[CONCIV_SESSION_HEADER]: engine.session.id, [CONCIV_BROWSER_TAB_HEADER]: 'tab_not-a-tab'},
    })
    await expect(malformed.registry.invoke({name: 'measure_in_tab_direct', input: {length: 5}})).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    })

    fromPage.close()
    pageGone.abort()
    await Promise.all([holding, ...shown].map((open) => open.catch(() => 'closed')))
  })

  test('a tool placed in a tab is offered to a chat that was never shown in a page while any page is open, and runs with no ask, but a deny the chat holds of its own outranks the page-open allow', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/toolbox']})
    const stranger = await engine.newSession('Stranger')
    const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const page = BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000009')
    const gone = new AbortController()
    const opened = await engine.event('tab.opened', {data: {tabId: page}})
    const holding = widget.tabs
      .open(
        {
          connectionId: 'stranger-page',
          tab: {id: page, url: 'http://localhost:5173/shelf', title: 'Plant shelf', focused: true, visible: true},
        },
        {signal: gone.signal},
      )
      .catch(() => 'closed')
    await opened.arrived

    expect(await stranger.tool('measure_in_tab_direct').call({length: 2})).toEqual({tab: page, input: {length: 2}})

    expect(await stranger.tool('deny_tool').call({tool: 'measure_in_tab_direct'})).toEqual({ok: true})
    await engine.reply(TestLLM.text('Nothing to measure'))
    await stranger.send('What can you call?')
    expect((await engine.requests()).at(-1)?.tools).toEqual(
      expect.not.arrayContaining([expect.objectContaining({name: 'measure_in_tab_direct'})]),
    )

    gone.abort()
    await holding
  })

  test('an outside agent calls a tool that is not in code mode by its own name, and code mode does not have it', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/toolbox']})

    expect(await engine.session.tool('measure_direct').call({length: 3})).toEqual({text: 'measured 3 cm'})
    expect(await engine.outside().call('measure_direct', {length: 3})).toEqual(expect.objectContaining({isError: true}))
  })

  test('a tool that adds a note for the model answers a test call with its result, in code mode and by its own name', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/toolbox']})

    expect(await engine.session.tool('measure_noted').call({length: 3})).toEqual({text: 'measured 3 cm'})
    expect(await engine.session.tool('measure_noted_direct').call({length: 3})).toEqual({text: 'measured 3 cm'})
  })
})

describe.concurrent('the model calls a plugin tool', () => {
  test('the tool is offered by its own name and its result reaches the next request', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/toolbox']})
    await engine.reply(TestLLM.toolCall('c1', 'measure_direct', {length: 2}), TestLLM.text('It is 2 cm'))

    await engine.session.send('How long is it?')

    const [first, second] = await engine.requests()
    expect(first?.tools).toEqual(expect.arrayContaining([expect.objectContaining({name: 'measure_direct'})]))
    expect(second?.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({role: 'tool', toolCallId: 'c1', content: expect.stringContaining('measured 2 cm')}),
      ]),
    )
  })

  test('a tool that throws hands its error text to the model', async ({createEngine, expect}) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/toolbox']})
    await engine.reply(TestLLM.toolCall('c1', 'explode', {}), TestLLM.text('Sorry'))

    await engine.session.send('Measure it')

    expect((await engine.requests())[1]?.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: 'tool',
          toolCallId: 'c1',
          content: expect.stringContaining('The ruler snapped'),
        }),
      ]),
    )
  })

  test('the execute.before hook changes the input and the execute.after hook changes the result', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({
      plugins: ['./test/fixtures/plugins/toolbox', './test/fixtures/plugins/tool-hooks'],
    })
    await engine.reply(TestLLM.toolCall('c1', 'measure_direct', {length: 2}), TestLLM.text('It is 4 cm'))

    await engine.session.send('How long is it?')

    expect((await engine.requests())[1]?.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: 'tool',
          toolCallId: 'c1',
          content: expect.stringContaining('measured 4 cm, checked'),
        }),
      ]),
    )
  })

  test('Stop aborts a running tool and the model is not asked again, and the plugin hears the start its tool sent on the unit of that event', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({logLevel: 'info', plugins: ['./test/fixtures/plugins/slow-tool']})
    await engine.reply(TestLLM.toolCall('c1', 'wait_for_stop', {}), TestLLM.text('Never asked'))
    const started = await engine.event('rpc.slow.started')
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const heardStart = await rpc.logs.tail({where: 'message == "slow-tool.rpc.slow.started"'})
    const heardStartLogged = heardStart.next()

    const turn = engine.session.send('Wait for me')
    await started.arrived
    await engine.session.stop()
    await turn

    expect(await engine.session.tool('stop_outcome').call({})).toEqual({outcome: 'aborted'})
    expect(await engine.requests()).toHaveLength(1)
    expect((await heardStartLogged).value).toEqual(
      expect.objectContaining({
        data: expect.objectContaining({
          requestLogs: expect.arrayContaining([
            expect.objectContaining({level: 'info', message: 'the slow tool heard its start'}),
          ]),
        }),
      }),
    )
    await heardStart.return()
  })
})
