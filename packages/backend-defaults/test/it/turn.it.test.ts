import {describe} from 'vitest'
import {TestLLM} from '../utils/engine.js'
import {test} from '../utils/engine-test.js'
import {sendTurn} from '../utils/program-rows.js'
import type {ChatEvent} from '@conciv/types/chat-event-types'

describe.concurrent('a conversation', () => {
  test('an empty message is refused', async ({createEngine, expect}) => {
    const engine = await createEngine()

    await expect(engine.session.send('')).rejects.toThrow('the message is empty')
    expect(await engine.requests()).toEqual([])
  })

  test.for([
    {prompt: 'default', systemPrompt: undefined, first: /^You are the conciv chat agent/},
    {prompt: 'custom', systemPrompt: 'You are a pirate', first: /^You are a pirate$/},
    {prompt: 'off', systemPrompt: false, first: /^# Code Mode/},
  ])(
    'the configured system prompt reaches the agent: $prompt',
    async ({systemPrompt, first}, {createEngine, expect}) => {
      const engine = await createEngine({systemPrompt})
      await engine.reply(TestLLM.text('Ahoy'))

      await engine.session.send('Hello')

      const [request] = await engine.requests()
      expect(request?.system[0]).toEqual(expect.stringMatching(first))
    },
  )
})

describe.concurrent('plugin hooks', () => {
  test("a plugin's prompt and context hooks change the request the agent gets", async ({createEngine, expect}) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/prompt-rewriter']})
    await engine.reply(TestLLM.text('Bonjour'))

    await engine.session.send('Hello')

    const [request] = await engine.requests()
    expect(request?.system).toContain('Answer in French')
    expect(request?.messages).toMatchObject([
      {role: 'user', content: [{type: 'text', content: 'Hello, rewritten by the plugin'}]},
      {role: 'user', content: 'The plugin was here'},
    ])
  })
})

describe.concurrent('the session', () => {
  test('the first message titles the session and a later one leaves the title', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine()
    const rpc = connect(engine)
    await engine.reply(TestLLM.text('Lisbon is lovely'), TestLLM.text('Booked'))

    await engine.session.send('Plan a trip to Lisbon')
    await engine.session.send('And book a hotel')

    await expect(rpc.sessions.get({sessionId: engine.session.id})).resolves.toMatchObject({
      title: 'Plan a trip to Lisbon',
    })
  })

  test('deleting a session with a running reply ends the run, drops its draft and tells plugins', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine()
    const sessionId = engine.session.id
    const rpc = connect(engine)
    await engine.reply(TestLLM.hang())
    const gate = await engine.gate()
    const deleted = await engine.event('session.deleted')

    const sent = engine.session.send('Write a long story')
    await gate.started
    await rpc.drafts.set({
      sessionId,
      text: 'A half-written note',
      selectionStart: 0,
      selectionEnd: 0,
      updatedAt: Date.now(),
    })
    await gate.release()
    await rpc.sessions.delete({sessionId})

    await expect(sent).resolves.toBeUndefined()
    await expect(deleted.arrived).resolves.toMatchObject({data: {sessionID: sessionId}})
    await expect(rpc.drafts.get({sessionId})).resolves.toBeNull()
  })

  test("a finished turn records its token usage and the harness's context size and window on the session", async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine({}, {harnesses: [{id: 'engine', contextTokens: 1200, contextWindow: 200_000}]})
    const rpc = connect(engine)
    await engine.reply(TestLLM.text('Hello there, how can I help?'))

    await engine.session.send('Hello')

    const session = await rpc.sessions.get({sessionId: engine.session.id})
    expect(session.usage?.inputTokens).toBeGreaterThan(0)
    expect(session.usage?.outputTokens).toBeGreaterThan(0)
    expect(session.usage).toMatchObject({contextTokens: 1200, contextWindow: 200_000})
  })
})

describe.concurrent('model and harness', () => {
  test('a send carries the model and effort the user picked: a refused first send leaves no session, the first accepted one makes the session with them, a refused later one changes nothing, an accepted later one changes them, and a send with a model to the deleted session is refused and leaves its model as it was', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine()
    const sessionId = 'ses_00000000-0000-4000-8000-000000000002'
    const rpc = connect(engine)
    await engine.reply(TestLLM.text('Thinking hard'), TestLLM.text('Quick now'))

    await expect(sendTurn(rpc, sessionId, 'Hello', {model: 'gpt-0'})).rejects.toMatchObject({code: 'UNKNOWN_MODEL'})
    await expect(sendTurn(rpc, sessionId, 'Hello', {model: 'claude-haiku-4-5', effort: 'high'})).rejects.toMatchObject({
      code: 'UNSUPPORTED_EFFORT',
    })
    await expect(rpc.sessions.get({sessionId})).rejects.toMatchObject({code: 'NOT_FOUND'})
    expect((await rpc.sessions.list({includeHidden: true})).sessions.map((listed) => listed.id)).not.toContain(
      sessionId,
    )

    await sendTurn(rpc, sessionId, 'Hello', {model: 'sonnet', effort: 'high'})
    expect(await rpc.sessions.get({sessionId})).toMatchObject({model: 'sonnet', effort: 'high'})

    await expect(sendTurn(rpc, sessionId, 'Again', {model: 'claude-haiku-4-5', effort: 'high'})).rejects.toMatchObject({
      code: 'UNSUPPORTED_EFFORT',
    })
    expect(await rpc.sessions.get({sessionId})).toMatchObject({model: 'sonnet', effort: 'high'})

    await sendTurn(rpc, sessionId, 'Again', {model: 'claude-haiku-4-5'})
    expect(await rpc.sessions.get({sessionId})).toMatchObject({model: 'claude-haiku-4-5', effort: null})

    await expect(sendTurn(rpc, sessionId, 'Once more', {model: 'gpt-0'})).rejects.toMatchObject({
      code: 'UNKNOWN_MODEL',
    })
    expect(await engine.requests()).toMatchObject([{model: 'sonnet', effort: 'high'}, {model: 'claude-haiku-4-5'}])

    await rpc.sessions.delete({sessionId})
    await expect(sendTurn(rpc, sessionId, 'After', {model: 'sonnet', effort: 'high'})).rejects.toMatchObject({
      code: 'DELETED',
    })
    await rpc.sessions.restore({sessionId})
    expect(await rpc.sessions.get({sessionId})).toMatchObject({model: 'claude-haiku-4-5', effort: null})
  })

  test('a harness picked before the first message makes the session, a session switched to another harness sends its next turn there with the whole history, the harness it left keeps its thread so that thread still answers with this chat and is reopened when the chat switches back, two first sends to one new chat at once both answer and make one session, and a model pick on a session whose harness is not configured is refused at once', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine(
      {},
      {harnesses: [{id: 'engine'}, {id: 'second', models: [{id: 'gpt-6', name: 'GPT 6'}]}]},
    )
    const sessionId = engine.session.id
    const rpc = connect(engine)
    await engine.reply(
      TestLLM.text('Hello Ada'),
      TestLLM.text('You said your name is Ada'),
      TestLLM.text('Back where it started'),
      TestLLM.text('Hi'),
      TestLLM.text('Hi again'),
    )
    const unsent = 'ses_00000000-0000-4000-8000-000000000001'

    await rpc.sessions.switchHarness({sessionId: unsent, harnessId: 'second'})
    await expect(rpc.sessions.get({sessionId: unsent})).resolves.toMatchObject({harnessKind: 'second'})
    expect((await rpc.markers.list({sessionId: unsent})).map((marker) => marker.kind)).toEqual(['new'])

    await engine.session.send('My name is Ada')
    const onFirst = (await rpc.sessions.get({sessionId})).native
    expect(onFirst).toEqual({harnessKind: 'engine', cwd: expect.any(String), nativeId: expect.any(String)})
    if (onFirst === null) throw new Error('the first harness recorded no thread')

    await rpc.sessions.switchHarness({sessionId, harnessId: 'second', model: 'gpt-6'})

    await expect(rpc.sessions.get({sessionId})).resolves.toMatchObject({native: null})
    await expect(rpc.sessions.resolve({id: onFirst.nativeId})).resolves.toEqual({sessionId})
    await expect(rpc.sessions.open(onFirst)).resolves.toEqual({sessionId})

    await engine.session.send('What is my name?')
    await expect(rpc.sessions.get({sessionId})).resolves.toMatchObject({native: {...onFirst, harnessKind: 'second'}})

    const [, second] = await engine.requests()
    expect(second?.model).toBe('gpt-6')
    expect(second?.messages).toMatchObject([
      {role: 'user', content: 'My name is Ada'},
      {role: 'assistant', content: 'Hello Ada'},
      {role: 'user', content: 'What is my name?'},
    ])
    await expect(rpc.sessions.get({sessionId})).resolves.toMatchObject({harnessKind: 'second', model: 'gpt-6'})

    await rpc.sessions.switchHarness({sessionId, harnessId: 'engine'})
    await engine.session.send('Where am I?')

    await expect(rpc.sessions.get({sessionId})).resolves.toMatchObject({harnessKind: 'engine', native: onFirst})
    await expect(rpc.sessions.resolve({id: onFirst.nativeId})).resolves.toEqual({sessionId})

    const twice = 'ses_00000000-0000-4000-8000-000000000003'
    await Promise.all([
      sendTurn(rpc, twice, 'Hi', {model: 'sonnet'}),
      sendTurn(rpc, twice, 'Hi again', {model: 'sonnet'}),
    ])
    const listed = (await rpc.sessions.list({includeHidden: true})).sessions.map((session) => session.id)
    expect(listed.filter((id) => id === twice)).toHaveLength(1)
    await expect(rpc.sessions.get({sessionId: twice})).resolves.toMatchObject({harnessKind: 'engine', model: 'sonnet'})

    const unconfigured = await rpc.sessions.open({harnessKind: 'codex', cwd: engine.root, nativeId: 'gone-harness'})
    await expect(rpc.sessions.model({sessionId: unconfigured.sessionId, model: 'sonnet'})).rejects.toMatchObject({
      code: 'UNKNOWN_HARNESS',
    })
  })
})

describe.concurrent('native transcript', () => {
  test("a CLI's past session opens with its own transcript, and its next turn resumes it with only the new message", async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine(
      {},
      {
        harnesses: [
          {
            id: 'engine',
            sessions: [
              {
                id: 'past-login',
                cwd: '/workspace/shop',
                derivedTitle: 'Fix the login form',
                updatedAt: 1_000,
                messages: [
                  {id: 'm1', role: 'user', parts: [{type: 'text', content: 'Why does login fail?'}]},
                  {id: 'm2', role: 'assistant', parts: [{type: 'text', content: 'The token expired'}]},
                ],
              },
            ],
          },
        ],
      },
    )
    const rpc = connect(engine)
    await engine.reply(TestLLM.text('The reset link is sent by email'))

    const {sessionId} = await rpc.sessions.open({harnessKind: 'engine', cwd: '/workspace/shop', nativeId: 'past-login'})
    const imported = await rpc.chat.hydrate({sessionId})

    expect(imported.messages).toMatchObject([
      {role: 'user', parts: [expect.objectContaining({type: 'text', content: 'Why does login fail?'})]},
      {role: 'assistant', parts: [expect.objectContaining({type: 'text', content: 'The token expired'})]},
    ])

    const turn = await rpc.chat.send({
      sessionId,
      runId: 'run-resumed',
      messages: [{id: 'message-1', role: 'user', content: 'And the reset link?'}],
    })
    const events: ChatEvent[] = []
    for await (const event of turn) {
      events.push(event)
      if (event.type !== 'CUSTOM' || event.name !== 'conciv.message-received') continue
      expect(event.value).toEqual({runId: 'run-resumed', messageId: 'message-1'})
      const saved = await rpc.chat.hydrate({sessionId})
      expect(saved.messages).toContainEqual(expect.objectContaining({id: 'message-1', role: 'user'}))
    }
    expect(events.filter((event) => event.type === 'CUSTOM' && event.name === 'conciv.message-received')).toHaveLength(
      1,
    )

    expect(events).toContainEqual(expect.objectContaining({type: 'RUN_FINISHED'}))
    const [request] = await engine.requests()
    expect(request?.messages).toMatchObject([{role: 'user', content: 'And the reset link?'}])
  })
})

describe.concurrent('a long tool loop', () => {
  test('a turn with nine tool calls in a row runs every tool and ends with the final answer', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine()
    const rpc = connect(engine)
    const callIds = Array.from({length: 9}, (_, index) => `call-${index + 1}`)
    await engine.reply(
      ...callIds.map((id, index) =>
        TestLLM.toolCall(id, 'execute_typescript', {typescriptCode: `return ${index + 1}`}),
      ),
      TestLLM.text('All nine steps are done'),
    )

    await engine.session.send('Do nine steps')

    const requests = await engine.requests()
    expect(requests).toHaveLength(10)
    expect(requests.at(-1)?.messages.filter((message) => message.role === 'tool')).toMatchObject(
      callIds.map((toolCallId, index) => ({toolCallId, content: expect.stringContaining(String(index + 1))})),
    )
    const {messages} = await rpc.chat.hydrate({sessionId: engine.session.id})
    expect(messages.at(-1)?.parts.at(-1)).toMatchObject({type: 'text', content: 'All nine steps are done'})
  })
})

describe.concurrent('several tool calls in one step', () => {
  test('the agent calls two tools in one step, the next request carries both results in call order, and the saved thread shows both calls with their results', async ({
    createEngine,
    connect,
    expect,
  }) => {
    const engine = await createEngine()
    const rpc = connect(engine)
    await engine.reply(
      TestLLM.toolCalls(
        {id: 'c1', name: 'execute_typescript', input: {typescriptCode: "return 'first'"}},
        {id: 'c2', name: 'execute_typescript', input: {typescriptCode: "return 'second'"}},
      ),
      TestLLM.text('Both steps are done'),
    )

    await engine.session.send('Do both steps at once')

    const {messages} = await rpc.chat.hydrate({sessionId: engine.session.id})
    expect(messages.flatMap((message) => message.parts)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({type: 'tool-call', id: 'c1', name: 'execute_typescript'}),
        expect.objectContaining({type: 'tool-call', id: 'c2', name: 'execute_typescript'}),
        expect.objectContaining({type: 'tool-result', toolCallId: 'c1', content: expect.stringContaining('first')}),
        expect.objectContaining({type: 'tool-result', toolCallId: 'c2', content: expect.stringContaining('second')}),
      ]),
    )
    expect(messages.at(-1)?.parts.at(-1)).toMatchObject({type: 'text', content: 'Both steps are done'})
    const [, second] = await engine.requests()
    expect(second?.messages.slice(-2)).toMatchObject([
      {role: 'tool', toolCallId: 'c1', content: expect.stringContaining('first')},
      {role: 'tool', toolCallId: 'c2', content: expect.stringContaining('second')},
    ])
  })
})
