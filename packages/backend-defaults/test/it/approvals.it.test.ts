import {describe, expect} from 'vitest'
import {test} from '../utils/engine-test.js'
import {TestLLM} from '../utils/engine.js'

describe('ui questions', () => {
  const ASK = "return await external_conciv_ui({kind: 'confirm', question: 'Ship the release?'})"

  test('a question nobody answers tells the agent it is not answered yet', async ({
    createEngine,
    openTab,
    expect: asserted,
  }) => {
    const engine = await createEngine({}, {timeouts: {uiCallWaitMs: 50, uiAnswerWaitMs: 50}})
    await openTab(engine)
    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {typescriptCode: ASK}),
      TestLLM.text('Going on without the answer'),
    )

    await engine.session.send('Ask me before you ship')

    asserted((await engine.requests())[1]?.messages).toContainEqual(
      expect.objectContaining({
        role: 'tool',
        content: expect.stringContaining(
          'The user has not answered yet. Continue without the answer; it may arrive as a later message.',
        ),
      }),
    )
  })

  test('a question asked with no page open is refused with the dev server named, not with a user who was never asked', async ({
    createEngine,
    expect: asserted,
  }) => {
    const engine = await createEngine({}, {timeouts: {uiCallWaitMs: 50, uiAnswerWaitMs: 50}})
    await engine.reply(
      TestLLM.toolCall('c1', 'execute_typescript', {typescriptCode: ASK}),
      TestLLM.text('Going on without asking'),
    )

    await engine.session.send('Ask me before you ship')

    const answered = (await engine.requests())[1]?.messages.find((message) => message.role === 'tool')
    asserted(JSON.stringify(answered)).toContain(engine.root)
    asserted(JSON.stringify(answered)).toContain('no browser page of it is open')
    asserted(JSON.stringify(answered)).not.toContain('The user has not answered yet')
  })
})
