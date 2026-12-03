import {describe, expect, it} from 'vitest'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {coalesceTurns, diffTurns} from '../../src/store/grouping.js'

describe('an activity row no renderer draws', () => {
  it('makes no turn live, and the turns keep their keys when the reload leaves it out', () => {
    const prompt: ChatMessage = {id: 'run-1-user', role: 'user', parts: [{type: 'text', content: 'Fix the header'}]}
    const sandboxStatus: ChatMessage = {
      id: 'sandbox-run-1',
      role: 'activity',
      parts: [
        {type: 'activity', activityType: 'sandbox.status', content: {status: 'ready', provider: 'local-process'}},
      ],
    }
    const reply: ChatMessage = {id: 'run-1-text', role: 'assistant', parts: [{type: 'text', content: 'Done'}]}

    const live = coalesceTurns([prompt, sandboxStatus, reply])
    expect(live.map((turn) => [turn.key, turn.role])).toEqual([
      ['run-1-user', 'user'],
      ['run-1-text', 'assistant'],
    ])

    const reloaded = diffTurns(live, [prompt, sandboxStatus, reply], [prompt, reply])
    expect(reloaded).toEqual(live)
    expect(reloaded[1]).toBe(live[1])
  })
})
