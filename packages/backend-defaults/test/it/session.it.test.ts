import {describe} from 'vitest'
import {makeRpcClient} from '@conciv/client'
import {browserClient} from '@internal/engine-kit'
import {BrowserTabId} from '@conciv/types/chat-types'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'

describe.concurrent('sessions and events', () => {
  test('the experimental.idle hook runs once a turn has ended', async ({createEngine, expect}) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/session-watcher']})
    await engine.reply(TestLLM.text('Done'))

    await engine.session.send('Do it')

    expect(await engine.session.tool('idle_session').call({})).toEqual({sessionId: engine.session.id})
  })

  test('a plugin receives the session-created event of a session the user made on its own unit named for the plugin and the event, which holds the line the plugin logged, creates a session and lists it beside the sessions the user made, and renames its own session and reads it back', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({logLevel: 'info', plugins: ['./test/fixtures/plugins/session-watcher']})
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const heard = await rpc.logs.tail({
      where: `message == "session-watcher.session.created" && data.sessionID != "${engine.session.id}"`,
    })
    const heardLogged = heard.next()
    const other = await engine.newSession('Second')
    expect(await engine.session.tool('created_session').call({sessionID: other.id})).toEqual({
      event: {sessionID: other.id},
    })
    expect((await heardLogged).value).toEqual(
      expect.objectContaining({
        level: 'info',
        data: expect.objectContaining({
          action: 'session-watcher.session.created',
          requestLogs: expect.arrayContaining([
            expect.objectContaining({level: 'info', message: 'the watcher heard a session'}),
          ]),
        }),
      }),
    )
    await heard.return()
    expect(await engine.session.tool('session_rename').call({title: 'Launch plan'})).toEqual({title: 'Launch plan'})

    const created = await engine.session.tool('session_create').call({title: 'From the plugin'})

    expect(created).toEqual({id: expect.any(String), title: 'From the plugin'})
    expect(await engine.session.tool('session_list').call({})).toEqual({
      sessions: expect.arrayContaining([
        {id: engine.session.id, title: 'Launch plan'},
        {id: other.id, title: 'Second'},
        created,
      ]),
    })
  })

  test('a plugin hears each run start and end', async ({createEngine, expect}) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/session-watcher']})

    await engine.reply(TestLLM.text('First answer'))
    await engine.session.send('one')
    await engine.reply(TestLLM.failAfter(new Error('the model is down')))
    await expect(engine.session.send('two')).rejects.toThrow('the model is down')
    const gate = await engine.gate()
    await engine.reply(TestLLM.text('Never shown'))
    const held = engine.session.send('three')
    await gate.started
    await engine.session.stop()
    await held

    expect(await engine.session.tool('runs_heard').call({count: 6})).toEqual({
      heard: [
        'session.execution.started',
        'session.execution.succeeded',
        'session.execution.started',
        'session.execution.failed',
        'session.execution.started',
        'session.execution.interrupted',
      ],
    })
  })
})

describe.concurrent('session.synthetic', () => {
  test('notices reach the model in order: an idle wake sends the notice text only, queued input goes one run at a time with steering before the next queued input, and a resume-false notice goes ahead of the next user message', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/inbox-notices']})
    await engine.reply(
      TestLLM.text('Read them'),
      TestLLM.text('One'),
      TestLLM.text('Two'),
      TestLLM.text('Three'),
      TestLLM.text('Four'),
      TestLLM.text('Answered'),
    )
    const notice = engine.session.tool('notice')
    const idles = engine.session.tool('idles_heard')
    const woken = await engine.gate()

    await notice.call({
      text: 'Instructions from: /repo/sub/AGENTS.md\ncontent',
      description: 'Loaded /repo/sub/AGENTS.md',
      metadata: {instruction: {paths: ['/repo/sub/AGENTS.md']}},
      delivery: 'queue',
    })
    await woken.started
    await woken.release()
    await idles.call({count: 1})

    const [wake] = await engine.requests()
    expect(wake?.messages.map(({role, content}) => ({role, content}))).toEqual([
      {role: 'user', content: 'Instructions from: /repo/sub/AGENTS.md\ncontent'},
    ])

    const firstStream = await engine.gate()
    const first = engine.session.send('Start working')
    await firstStream.started
    await notice.call({text: 'Queue first', delivery: 'queue'})
    await notice.call({text: 'Queue second', delivery: 'queue'})
    const secondStream = await engine.gate()
    await firstStream.release()
    await first
    await secondStream.started
    await notice.call({text: 'Steer before next queued input'})
    await notice.call({text: 'Also steer before next queued input'})
    await notice.call({text: 'Background completion before next queued input'})
    const thirdStream = await engine.gate()
    await secondStream.release()
    await thirdStream.started
    const fourthStream = await engine.gate()
    await thirdStream.release()
    await fourthStream.started
    await fourthStream.release()
    await idles.call({count: 2})

    await notice.call({text: 'Keep going', description: 'Continuing', resume: false})
    expect(await engine.requests()).toHaveLength(5)
    await engine.session.send('Last')

    const wakeText = 'Instructions from: /repo/sub/AGENTS.md\ncontent'
    const requests = await engine.requests()
    expect(requests.map((request) => request.messages.filter((message) => message.role === 'user'))).toMatchObject([
      [{content: wakeText}],
      [{content: wakeText}, {content: 'Start working'}],
      [{content: wakeText}, {content: 'Start working'}, {content: 'Queue first'}],
      [
        {content: wakeText},
        {content: 'Start working'},
        {content: 'Queue first'},
        {content: 'Steer before next queued input'},
        {content: 'Also steer before next queued input'},
        {content: 'Background completion before next queued input'},
      ],
      [
        {content: wakeText},
        {content: 'Start working'},
        {content: 'Queue first'},
        {content: 'Steer before next queued input'},
        {content: 'Also steer before next queued input'},
        {content: 'Background completion before next queued input'},
        {content: 'Queue second'},
      ],
      [
        {content: wakeText},
        {content: 'Start working'},
        {content: 'Queue first'},
        {content: 'Steer before next queued input'},
        {content: 'Also steer before next queued input'},
        {content: 'Background completion before next queued input'},
        {content: 'Queue second'},
        {content: 'Keep going'},
        {content: 'Last'},
      ],
    ])
  })

  test('a stop keeps queued input for the next run', async ({createEngine, expect}) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/inbox-notices']})
    await engine.reply(TestLLM.hang(), TestLLM.text('Resumed'), TestLLM.text('Went on'))
    const notice = engine.session.tool('notice')
    const stream = await engine.gate()
    const interrupted = await engine.event('session.execution.interrupted')
    const run = engine.session.send('Interrupt current work')
    await stream.started

    await notice.call({text: 'Run after interrupt', delivery: 'queue'})
    await stream.release()
    await engine.session.stop()
    await run
    await interrupted.arrived
    expect(await engine.requests()).toHaveLength(1)
    const resumed = await engine.gate()
    await notice.call({text: 'Go on', delivery: 'queue'})
    await resumed.started
    const next = await engine.gate()
    await resumed.release()
    await next.started
    await next.release()

    const requests = await engine.requests()
    expect(requests).toHaveLength(3)
    expect(requests.map((request) => request.messages.filter((message) => message.role === 'user'))).toMatchObject([
      [{content: 'Interrupt current work'}],
      [{content: 'Interrupt current work'}, {content: 'Run after interrupt'}],
      [{content: 'Interrupt current work'}, {content: 'Run after interrupt'}, {content: 'Go on'}],
    ])
  })

  test('admission: a retry gets the first admission, another session reusing the id is refused with the conflict, and a deleted session refuses with session.NOT_FOUND and its waiting notice is gone', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/inbox-notices']})
    await engine.reply(TestLLM.text('Seen'))
    const other = await engine.newSession('Other')
    const doomed = await engine.newSession('Doomed')
    const notice = engine.session.tool('notice')
    const id = 'msg_original_completion'
    const input = {id, text: 'Original completion', description: 'Job', resume: false}
    const retry = {id, text: 'Ignore this', metadata: {source: 'retry'}, resume: false}
    const conflict = {refused: 'session.SYNTHETIC_CONFLICT', conflict: {sessionID: other.id, inputID: id}}

    const [synthetic, concurrent] = await Promise.all([notice.call(input), notice.call(input)])
    expect(synthetic).toEqual({
      id,
      sessionID: engine.session.id,
      time: {created: expect.any(Number)},
      type: 'synthetic',
      payload: {text: 'Original completion', description: 'Job'},
      delivery: 'steer',
    })
    expect(concurrent).toEqual(synthetic)
    expect(await notice.call(retry)).toEqual(synthetic)
    expect(await notice.call({...retry, sessionId: other.id})).toEqual(conflict)

    await engine.session.send('Go')

    expect(await notice.call(retry)).toMatchObject({
      id,
      type: 'synthetic',
      payload: {text: 'Original completion', description: 'Job'},
    })
    expect(await notice.call({...retry, sessionId: other.id})).toEqual(conflict)

    await notice.call({sessionId: doomed.id, id: 'msg_waiting_notice', text: 'Waiting', resume: false})
    await engine.session.tool('session_remove').call({sessionId: doomed.id})
    expect(await notice.call({sessionId: doomed.id, text: 'Too late'})).toEqual({refused: 'session.NOT_FOUND'})
    expect(await notice.call({id: 'msg_waiting_notice', text: 'Reused', resume: false})).toMatchObject({
      id: 'msg_waiting_notice',
      type: 'synthetic',
      payload: {text: 'Reused'},
    })

    const requests = await engine.requests()
    expect(requests).toHaveLength(1)
    expect(requests[0]?.messages.filter((message) => message.role === 'user')).toMatchObject([
      {content: 'Original completion'},
      {content: 'Go'},
    ])
  })

  test.for([false, true])(
    'the idle hook runs only once the session would go idle, and a notice it admits continues the session (resume: %s)',
    async (resume, {createEngine, expect}) => {
      const engine = await createEngine({
        plugins: [['./test/fixtures/plugins/inbox-notices', {idleNotice: {resume}}]],
      })
      await engine.reply(TestLLM.text('Background started'), TestLLM.text('Done'), TestLLM.text('Went on'))
      const idles = engine.session.tool('idles_heard')
      const first = await engine.gate()
      const running = engine.session.send('First')
      await first.started

      await engine.session.tool('notice').call({text: 'Background work completed'})
      const second = await engine.gate()
      await first.release()
      await running
      await second.started
      expect(await idles.call({count: 0})).toEqual({idles: []})
      await second.release()

      expect(await idles.call({count: 2})).toEqual({idles: [engine.session.id, engine.session.id]})
      const requests = await engine.requests()
      expect(requests).toHaveLength(3)
      expect(requests[1]?.messages.map(({role, content}) => ({role, content}))).toContainEqual({
        role: 'user',
        content: 'Background work completed',
      })
      expect(requests[2]?.messages.at(-1)).toMatchObject({role: 'user', content: 'Keep going'})
    },
  )

  test('a page is listed while its socket is connected, a second joins, focus moves, a reconnect takes the page over so the old socket leaves it open, the closing socket closes it once, no other socket updates it, the engine restarts and the page connects again, and deleting a chat leaves the page open', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({logLevel: 'info'})
    const FIRST_TAB = BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000001')
    const SECOND_TAB = BrowserTabId.parse('tab_00000000-0000-4000-8000-000000000002')
    const openTab = (id: BrowserTabId, focused: boolean) => ({
      id,
      url: 'http://localhost:5173/shelf',
      title: 'Plant shelf',
      focused,
      visible: true,
    })
    const widget = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    const {sessionId} = await widget.sessions.create()
    await widget.sessions.rename({sessionId, title: 'Plant shelf'})
    const reading = new AbortController()
    const closings = (await widget.event.subscribe({types: ['tab.closed']}, {signal: reading.signal}))[
      Symbol.asyncIterator
    ]()
    expect((await closings.next()).value).toMatchObject({type: 'server.connected'})
    const changes = (await widget.tabs.changes())[Symbol.asyncIterator]()
    await changes.next()
    const first = browserClient(engine.address.apiBase, {
      token: engine.address.token,
      page: () => openTab(FIRST_TAB, false),
    })
    await changes.next()
    const second = browserClient(engine.address.apiBase, {
      token: engine.address.token,
      page: () => openTab(SECOND_TAB, true),
    })
    await changes.next()
    await expect(widget.tabs.list({})).resolves.toEqual({
      tabs: [openTab(SECOND_TAB, true), openTab(FIRST_TAB, false)],
      focusedTabId: SECOND_TAB,
    })

    await first.rpc.tabs.state({tab: openTab(FIRST_TAB, true)})
    await changes.next()
    await expect(widget.tabs.list({})).resolves.toEqual({
      tabs: [openTab(FIRST_TAB, true), openTab(SECOND_TAB, false)],
      focusedTabId: FIRST_TAB,
    })

    const reconnected = browserClient(engine.address.apiBase, {
      token: engine.address.token,
      page: () => openTab(FIRST_TAB, true),
    })
    await changes.next()
    await expect(first.rpc.tabs.state({tab: openTab(FIRST_TAB, false)})).rejects.toThrow(
      expect.objectContaining({code: 'UNAVAILABLE'}),
    )
    await expect(widget.tabs.list({})).resolves.toEqual({
      tabs: [openTab(FIRST_TAB, true), openTab(SECOND_TAB, false)],
      focusedTabId: FIRST_TAB,
    })
    first.close()
    second.close()
    await changes.next()
    expect((await closings.next()).value).toMatchObject({type: 'tab.closed', data: {tabId: SECOND_TAB}})
    await expect(widget.tabs.list({})).resolves.toEqual({
      tabs: [openTab(FIRST_TAB, true)],
      focusedTabId: FIRST_TAB,
    })
    await expect(widget.tabs.state({tab: openTab(FIRST_TAB, true)})).rejects.toThrow(
      expect.objectContaining({code: 'UNAVAILABLE'}),
    )
    await expect(reconnected.rpc.tabs.state({tab: openTab(SECOND_TAB, true)})).rejects.toThrow(
      expect.objectContaining({code: 'UNAVAILABLE'}),
    )
    expect((await widget.logs.query({where: 'has(data.abort)'})).events).toEqual([])

    reconnected.close()
    await changes.next()
    expect((await closings.next()).value).toMatchObject({type: 'tab.closed', data: {tabId: FIRST_TAB}})
    await expect(widget.tabs.list({})).resolves.toEqual({tabs: [], focusedTabId: null})

    reading.abort()
    await changes.return?.()
    await engine.restart()
    await expect(widget.tabs.list({})).resolves.toEqual({tabs: [], focusedTabId: null})

    const restarted = (await widget.tabs.changes())[Symbol.asyncIterator]()
    await restarted.next()
    const afterRestart = browserClient(engine.address.apiBase, {
      token: engine.address.token,
      page: () => openTab(FIRST_TAB, false),
    })
    await restarted.next()
    await expect(widget.tabs.list({})).resolves.toEqual({tabs: [openTab(FIRST_TAB, true)], focusedTabId: FIRST_TAB})

    await widget.sessions.delete({sessionId})
    await expect(widget.tabs.list({})).resolves.toEqual({tabs: [openTab(FIRST_TAB, true)], focusedTabId: FIRST_TAB})
    await restarted.return?.()
    afterRestart.close()
  })
})
