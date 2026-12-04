import {describe, expect, it} from 'vitest'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {childCallsFor, coalesceTurns, diffTurns} from '../../src/store/grouping.js'

describe('an activity row no renderer draws', () => {
  it('makes no turn live, and the turns keep their keys when the reload leaves it out', () => {
    const prompt: ChatMessage = {id: 'run-1-user', role: 'user', parts: [{type: 'text', content: 'Fix the header'}]}
    const approvalRow: ChatMessage = {
      id: 'approval-run-1',
      role: 'activity',
      parts: [{type: 'activity', activityType: 'sandbox.approval', content: {status: 'pending', title: 'bash'}}],
    }
    const reply: ChatMessage = {id: 'run-1-text', role: 'assistant', parts: [{type: 'text', content: 'Done'}]}

    const live = coalesceTurns([prompt, approvalRow, reply])
    expect(live.map((turn) => [turn.key, turn.role])).toEqual([
      ['run-1-user', 'user'],
      ['run-1-text', 'assistant'],
    ])

    const reloaded = diffTurns(live, [prompt, approvalRow, reply], [prompt, reply])
    expect(reloaded).toEqual(live)
    expect(reloaded[1]).toBe(live[1])
  })
})

describe('a code mode program row', () => {
  const program = {
    job: 'cm_1',
    origin: 'chat',
    status: 'succeeded',
    calls: [
      {
        id: 'call_1',
        name: 'external_forecast',
        args: {city: 'Lisbon'},
        status: 'succeeded',
        result: {sky: 'sunny'},
        time: {start: 1, end: 2},
      },
    ],
    console: [],
  }

  function programRow(toolCallId: string | null): ChatMessage {
    return {
      id: 'codemode-cm_1',
      role: 'activity',
      parts: [{type: 'activity', activityType: 'code-mode.calls', content: {...program, toolCallId}}],
    }
  }

  function executeCall(id: string, output?: unknown): ChatMessage {
    return {
      id: `${id}-message`,
      role: 'assistant',
      parts: [
        {
          type: 'tool-call',
          id,
          name: 'execute_typescript',
          arguments: '{}',
          state: output === undefined ? 'input-complete' : 'complete',
          ...(output === undefined ? {} : {output}),
        },
      ],
    }
  }

  it.for([
    {link: 'the harness call id it names', toolCallId: 'c2', first: undefined, rowAt: 0},
    {link: 'the result that names its job, after a reload', toolCallId: null, first: {job: 'cm_1'}, rowAt: 3},
    {link: 'the call running in the stream while the program runs', toolCallId: null, first: undefined, rowAt: 3},
  ])('shows its calls under the program it links by $link, and makes no turn', ({toolCallId, first, rowAt}) => {
    const prompt: ChatMessage = {id: 'run-1-user', role: 'user', parts: [{type: 'text', content: 'Weather?'}]}
    const named = toolCallId === 'c2'
    const messages = [prompt, executeCall('c1', first), ...(named ? [executeCall('c2')] : [])]
    const withRow = [...messages.slice(0, rowAt), programRow(toolCallId), ...messages.slice(rowAt)]
    const parent = named ? 'c2' : 'c1'

    const turns = coalesceTurns(withRow)

    expect(turns.map((turn) => turn.key)).toEqual(coalesceTurns(messages).map((turn) => turn.key))
    expect(childCallsFor(turns[1]?.parts ?? [], parent)).toEqual([
      expect.objectContaining({
        id: 'call_1',
        name: 'external_forecast',
        input: {city: 'Lisbon'},
        state: 'complete',
        output: {sky: 'sunny'},
        metadata: {parentToolCallId: parent, time: {start: 1}},
      }),
    ])
  })
})
