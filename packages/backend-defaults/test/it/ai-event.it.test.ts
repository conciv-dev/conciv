import {describe} from 'vitest'
import {TestLLM} from '../utils/engine.js'
import {makeRpcClient} from '@conciv/client'
import {test} from '../utils/engine-test.js'

describe('a chat turn says what it did', () => {
  test('a turn that called tools stores one row carrying its call count, model, provider, token counts, finish reason and every tool call in order with its outcome, a tool that threw among them, and a turn the user stopped stores that the cancel was asked for and how long it ran', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({
      logLevel: 'info',
      plugins: ['./test/fixtures/plugins/weather', './test/fixtures/plugins/toolbox'],
      permission: {weather_alerts: 'allow'},
    })
    const rpc = makeRpcClient(engine.address.apiBase, {token: engine.address.token})
    await engine.reply(
      TestLLM.toolCalls(
        {id: 'c1', name: 'weather_alerts', input: {city: 'Lisbon'}},
        {id: 'c2', name: 'weather_alerts', input: {city: 'Porto'}},
        {id: 'c3', name: 'explode', input: {}},
      ),
      TestLLM.text('No alerts today'),
    )

    await engine.session.send('Any weather alerts in Lisbon?')

    await engine.reply(TestLLM.hang())
    const gate = await engine.gate()
    const stopping = engine.session.send('Write a long story')
    await gate.started
    await gate.release()
    await engine.session.stop()
    await stopping

    const rows = (await rpc.logs.query({where: 'message == "chat.turn"', limit: 10})).events
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.data?.['ai'])).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          calls: 2,
          steps: 2,
          finishReason: 'stop',
          model: 'engine',
          provider: 'engine',
          inputTokens: expect.any(Number),
          outputTokens: expect.any(Number),
          totalTokens: expect.any(Number),
          totalDurationMs: expect.any(Number),
          toolCalls: ['weather_alerts', 'weather_alerts', 'explode'],
          tools: [
            expect.objectContaining({name: 'weather_alerts', success: true, durationMs: expect.any(Number)}),
            expect.objectContaining({name: 'weather_alerts', success: true, durationMs: expect.any(Number)}),
            expect.objectContaining({
              name: 'explode',
              success: false,
              error: expect.stringContaining('The ruler snapped'),
            }),
          ],
          stepsUsage: expect.arrayContaining([
            expect.objectContaining({
              model: expect.any(String),
              inputTokens: expect.any(Number),
              outputTokens: expect.any(Number),
            }),
          ]),
        }),
        expect.objectContaining({
          cancelRequested: true,
          abortReason: 'tanstack-ai:cancel-requested',
          totalDurationMs: expect.any(Number),
        }),
      ]),
    )
  })

  test("the AI SDK's own lines are stored only once the engine's level asks for them", async ({
    createEngine,
    expect,
  }) => {
    const reported = expect.objectContaining({
      data: expect.objectContaining({
        requestLogs: expect.arrayContaining([expect.objectContaining({message: '[ai] the AI SDK reported'})]),
      }),
    })

    const quiet = await createEngine({logLevel: 'info'})
    await quiet.reply(TestLLM.text('Hello'))
    await quiet.session.send('Say hello')
    const quietRpc = makeRpcClient(quiet.address.apiBase, {token: quiet.address.token})

    expect((await quietRpc.logs.query({where: 'message == "ai.sdk"', limit: 200})).events).not.toContainEqual(reported)

    const loud = await createEngine({logLevel: 'debug'})
    await loud.reply(TestLLM.text('Hello'))
    await loud.session.send('Say hello')
    const loudRpc = makeRpcClient(loud.address.apiBase, {token: loud.address.token})

    expect((await loudRpc.logs.query({where: 'message == "ai.sdk"', limit: 200})).events).toContainEqual(reported)
  })
})
