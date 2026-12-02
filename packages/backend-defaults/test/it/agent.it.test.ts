import {describe} from 'vitest'
import {test} from '../utils/engine-test.js'

describe.concurrent('agent tools', () => {
  test.for([
    {tool: 'agent_snapshot', input: {}},
    {tool: 'agent_act', input: {steps: [{ref: 'Save', action: 'press'}]}},
    {tool: 'agent_query', input: {text: 'Save'}},
    {tool: 'agent_history', input: {op: 'entries'}},
  ])('with no widget on the session $tool says to open the widget', async ({tool, input}, {createEngine, expect}) => {
    const engine = await createEngine()

    const failure = await engine.session.tool(tool).failure(input)

    expect(failure.message).toContain(
      'No conciv widget shows this session. Open the widget on this session, then call again.',
    )
  })
})
