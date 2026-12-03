import {describe, expect} from 'vitest'
import {ChatEventType, sessionRunEvent, type ChatEvent} from '@conciv/types/chat-event-types'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'

describe('offered tools', () => {
  test.for<{effect: 'allow' | 'deny'; offered: boolean}>([
    {effect: 'allow', offered: true},
    {effect: 'deny', offered: false},
  ])(
    'a plugin tool the permission rules $effect is offered to the agent: $offered',
    async ({effect, offered}, {createEngine}) => {
      const engine = await createEngine({
        plugins: ['./test/fixtures/plugins/weather'],
        permission: {weather_alerts: effect},
      })
      await engine.reply(TestLLM.text('No alerts today'))

      await engine.session.send('Any weather alerts in Lisbon?')

      const [request] = await engine.requests()
      const names = request?.tools.map((tool) => tool.name)
      expect(names).toContain('execute_typescript')
      expect(names).toContain('discover_tools')
      expect(names?.includes('weather_alerts')).toBe(offered)
    },
  )
})

describe('the agent program', () => {
  test("the agent's program calls a plugin tool, the agent gets the result and the call shows under the program, in the order it streamed", async ({
    createEngine,
    connect,
  }) => {
    const engine = await createEngine({plugins: ['./test/fixtures/plugins/weather']})
    const rpc = connect(engine)
    const events: AsyncIterator<ChatEvent> = (await rpc.chat.events({sessionId: engine.session.id}))[
      Symbol.asyncIterator
    ]()
    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {
        typescriptCode: "return await external_forecast({city: 'Lisbon'})",
      }),
      TestLLM.text('It is sunny in Lisbon'),
    )

    const sent = engine.session.send('What is the weather in Lisbon?')
    const announced = (await events.next()).value
    const runId = (announced === undefined ? null : sessionRunEvent.parse(announced))?.runId ?? ''
    const run = (await rpc.chat.join({runId}))[Symbol.asyncIterator]()
    const readReply = async (read: ChatEvent[] = []): Promise<ChatEvent[]> => {
      const next = await run.next()
      if (next.done === true || next.value.type === ChatEventType.TEXT_MESSAGE_END) return read
      return readReply([...read, next.value])
    }
    const labels: Partial<Record<string, (event: ChatEvent) => string>> = {
      [ChatEventType.TOOL_CALL_START]: (event) => `call ${'toolCallId' in event ? event.toolCallId : ''}`,
      [ChatEventType.TOOL_CALL_RESULT]: (event) => `result ${'toolCallId' in event ? event.toolCallId : ''}`,
      [ChatEventType.TEXT_MESSAGE_START]: () => 'text',
    }
    const streamed = (await readReply()).flatMap((event) => labels[event.type]?.(event) ?? [])
    await sent

    const [, second] = await engine.requests()
    expect(second?.messages.at(-1)).toMatchObject({
      role: 'tool',
      toolCallId: 'c1',
      content: expect.stringContaining('sunny'),
    })
    const {messages} = await rpc.chat.hydrate({sessionId: engine.session.id})
    expect(messages.flatMap((message) => message.parts)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({type: 'tool-call', id: 'c1', name: 'execute_typescript'}),
        expect.objectContaining({
          type: 'tool-call',
          name: expect.stringMatching(/forecast$/),
          metadata: expect.objectContaining({parentToolCallId: 'c1'}),
        }),
      ]),
    )
    const hydrated = messages
      .filter((message) => message.role === 'assistant')
      .flatMap((message) => message.parts)
      .flatMap((part) => {
        if (part.type === 'tool-call') return [`call ${part.id}`]
        if (part.type === 'tool-result') return [`result ${part.toolCallId}`]
        return part.type === 'text' ? ['text'] : []
      })
    expect(streamed).toEqual([
      'call c1',
      expect.stringMatching(/^call /),
      expect.stringMatching(/^result /),
      'result c1',
      'text',
    ])
    expect(hydrated).toEqual(streamed)
  })
})
