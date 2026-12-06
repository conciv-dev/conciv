import {describe, expect, it} from 'vitest'
import {
  readProgramEvent,
  startProgram,
  transitionCalls,
  type ProgramEnd,
  type ProgramEvent,
} from '../../src/codemode/program.js'

describe('the program a code mode job reports', () => {
  const fold = (events: readonly ProgramEvent[]) => events.reduce(transitionCalls, startProgram('cm_1', 'c1', 'chat'))
  const called: ProgramEvent = {type: 'call', id: 'call_1', name: 'forecast', args: {city: 'Lisbon'}, at: 1}

  it('folds the events code mode and the call wrapper report into one row', () => {
    const events = [
      readProgramEvent('code_mode:execution_started', {}, 0),
      readProgramEvent('conciv.code-mode-call', {callId: 'call_1', function: 'forecast', args: {city: 'Lisbon'}}, 1),
      readProgramEvent('conciv.code-mode-call', {callId: 'call_1', function: 'forecast', args: {city: 'Lisbon'}}, 1),
      readProgramEvent('code_mode:console', {level: 'log', message: 'asking'}, 2),
      readProgramEvent('conciv.code-mode-result', {callId: 'call_1', result: {sky: 'sunny'}}, 3),
      readProgramEvent('conciv.code-mode-call', {callId: 'call_2', function: 'read', args: {}}, 4),
      readProgramEvent('conciv.code-mode-error', {callId: 'call_2', error: 'no', outcome: 'denied'}, 5),
      readProgramEvent('code_mode:execution_finished', {success: false}, 6),
      readProgramEvent('code_mode:external_call', {name: 'forecast'}, 7),
    ]

    expect(events.at(-1)).toBeNull()
    expect(fold(events.flatMap((event) => (event === null ? [] : [event])))).toEqual({
      job: 'cm_1',
      toolCallId: 'c1',
      origin: 'chat',
      status: 'failed',
      calls: [
        {
          id: 'call_1',
          name: 'forecast',
          args: {city: 'Lisbon'},
          status: 'succeeded',
          result: {sky: 'sunny'},
          time: {start: 1, end: 3},
        },
        {
          id: 'call_2',
          name: 'read',
          args: {},
          status: 'failed',
          error: 'no',
          outcome: 'denied',
          time: {start: 4, end: 5},
        },
      ],
      console: [{level: 'log', message: 'asking', at: 2}],
    })
  })

  it.for<{end: ProgramEnd; error: string; outcome?: 'cancelled'}>([
    {end: 'cancelled', error: 'The program was stopped before this call finished', outcome: 'cancelled'},
    {end: 'failed', error: 'The program ended first'},
    {end: 'succeeded', error: 'The program ended first'},
  ])('a program that ends $end while a call runs marks the call failed', ({end, error, outcome}) => {
    const ended = fold([called, {type: 'ended', status: end, at: 9}])

    expect(ended.status).toBe(end)
    expect(ended.calls).toEqual([
      {
        id: 'call_1',
        name: 'forecast',
        args: {city: 'Lisbon'},
        status: 'failed',
        error,
        ...(outcome === undefined ? {} : {outcome}),
        time: {start: 1, end: 9},
      },
    ])
  })

  it('an end after the program finished keeps its status and settled calls', () => {
    const finished = fold([
      called,
      {type: 'result', id: 'call_1', result: null, at: 2},
      {type: 'finished', success: true, at: 3},
      {type: 'ended', status: 'cancelled', at: 4},
    ])

    expect(finished.status).toBe('succeeded')
    expect(finished.calls).toEqual([expect.objectContaining({status: 'succeeded', time: {start: 1, end: 2}})])
  })
})
