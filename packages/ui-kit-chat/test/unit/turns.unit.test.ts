import {describe, expect, it} from 'vitest'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {childCallsFor, coalesceTurns, diffTurns} from '../../src/store/grouping.js'

describe('a reload that changes the messages a turn was built from', () => {
  it('keeps every turn key, whether the reload leaves a message out or replaces the one that opened a turn', () => {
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

    const renamed: ChatMessage = {id: 'run-1-final', role: 'assistant', parts: [{type: 'text', content: 'Done'}]}
    const refreshed = diffTurns(live, [prompt, approvalRow, reply], [prompt, renamed])
    expect(refreshed.map((turn) => turn.key)).toEqual(['run-1-user', 'run-1-text'])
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
    {link: 'the harness call id it names', toolCallId: 'c2', output: undefined, parent: 'c2'},
    {link: 'the job its result object names', toolCallId: null, output: {success: true, job: 'cm_1'}, parent: 'c1'},
    {
      link: 'the job its result text names',
      toolCallId: null,
      output: JSON.stringify({success: true, result: {job: 'cm_1', status: 'running'}, job: 'cm_1'}),
      parent: 'c1',
    },
    {link: 'nothing yet, so it is under no card', toolCallId: null, output: undefined, parent: null},
    {link: 'a result that only mentions its job', toolCallId: null, output: 'see cm_1 "job":"cm_1"', parent: null},
  ])('links by $link, and makes no turn', ({toolCallId, output, parent}) => {
    const prompt: ChatMessage = {id: 'run-1-user', role: 'user', parts: [{type: 'text', content: 'Weather?'}]}
    const messages = [prompt, executeCall('c1', output), executeCall('c2')]

    const turns = coalesceTurns([...messages, programRow(toolCallId)])

    expect(turns.map((turn) => turn.key)).toEqual(coalesceTurns(messages).map((turn) => turn.key))
    expect([...childCallsFor(turns[1]?.parts ?? [], 'c1'), ...childCallsFor(turns[1]?.parts ?? [], 'c2')]).toEqual(
      parent === null
        ? []
        : [
            expect.objectContaining({
              id: 'call_1',
              name: 'external_forecast',
              input: {city: 'Lisbon'},
              state: 'complete',
              output: {sky: 'sunny'},
              metadata: {parentToolCallId: parent, time: {start: 1}},
            }),
          ],
    )
  })
})
