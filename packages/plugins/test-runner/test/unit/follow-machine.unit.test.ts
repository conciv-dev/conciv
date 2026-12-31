import {describe, expect, test} from 'vitest'
import type {TestRunResult} from '../../src/events.js'
import {createTestRunState} from '../../src/test-utils.js'
import {createFollowDispatch} from '../../src/follow-dispatch.js'
import {initialRunView, type RunView, transitionRunView} from '../../src/run-state.js'
import {createFollowState, type FollowEvent, transitionFollow} from '../../src/follow-machine.js'

describe('following a test run', () => {
  test('only the latest read applies status then current, and disposal ignores late deliveries', () => {
    let state = createFollowState()
    const step = (event: FollowEvent) => {
      const next = transitionFollow(state, event)
      state = next.state
      return next.effects
    }
    const {events} = createTestRunState()
    const status: TestRunResult = {
      tests: [{id: 'a', file: 'a.test.ts', name: 'a', state: 'pass', durationMs: 1}],
      summary: {passed: 1, failed: 0, skipped: 0, durationMs: 1},
      failures: [],
    }
    events.push({type: 'run-start', runId: 'b', files: ['b.test.ts']})
    const current = {events, unavailable: null}

    step({type: 'server-connected'})
    step({type: 'server-connected'})
    expect(step({type: 'read-done', attempt: 1, status, current})).toEqual([])
    expect(step({type: 'read-failed', attempt: 1, error: new Error('old connection')})).toEqual([])

    const effects = step({type: 'read-done', attempt: 2, status, current})
    expect(effects).toEqual([
      {type: 'apply', action: {type: 'status', result: status}},
      {type: 'apply', action: {type: 'current', ...current}},
    ])
    const view = effects.reduce<RunView>(
      (previous, effect) => (effect.type === 'apply' ? transitionRunView(previous, effect.action) : previous),
      initialRunView,
    )
    expect(view).toMatchObject({status: 'running', tests: []})

    step({type: 'server-connected'})
    expect(step({type: 'disposed'})).toEqual([])
    expect(step({type: 'read-done', attempt: 3, status, current})).toEqual([])
    expect(step({type: 'event', event: {type: 'run-unavailable', reason: 'late'}})).toEqual([])
    expect(step({type: 'server-connected'})).toEqual([])
  })

  test('a failed reset still starts the read and the queue advances past a broken transition', async () => {
    const reset = new Error('reset failed')
    const replay = new Error('replay failed')
    const read = new Error('read rejected')
    const errors: unknown[] = []
    const reported = Promise.withResolvers<void>()
    const seen: string[] = []
    const dispatch = createFollowDispatch(
      (effect) => {
        if (effect.type === 'apply') {
          seen.push(effect.action.type)
          if (effect.action.type === 'connected') throw reset
        }
        if (effect.type !== 'read') return
        seen.push('read')
        dispatch({
          type: 'read-done',
          attempt: effect.attempt,
          status: createTestRunState().last.result,
          get current(): never {
            throw replay
          },
        })
        dispatch({type: 'event', event: {type: 'run-start', runId: 'b', files: []}})
        seen.push('queued')
        return Promise.reject(read)
      },
      (error) => {
        errors.push(error)
        if (error === read) reported.resolve()
      },
    )

    dispatch({type: 'server-connected'})
    expect(seen).toEqual(['connected', 'read', 'queued', 'run-start'])
    await reported.promise
    expect(errors).toEqual([reset, replay, read])
  })
})
