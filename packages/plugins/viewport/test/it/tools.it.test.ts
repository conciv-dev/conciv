import {describe} from 'vitest'
import {TestLLM, test} from '@conciv/backend-test-utils'

describe('the agent shows the page at another viewport size', () => {
  test('the agent is told about the viewport skill, is offered the tool, and a call with no page open names the dev server to open one at', async ({
    createEngine,
    expect,
  }) => {
    const engine = await createEngine({plugins: ['@conciv/plugin-viewport']}, {})
    await engine.reply(TestLLM.text('I will look at it narrow'))
    await engine.session.send('Show me this at 390 wide')

    const [request] = await engine.requests()
    expect(request?.system.join('\n')).toContain('<id>viewport</id>')
    expect(request?.tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(['viewport_set']))

    const refused = await engine.session.tool('viewport_set').failure({size: {width: 390, height: 844}})
    expect(refused.message).toContain(engine.root)
  })
})
