import {describe, expect, it} from 'vitest'
import {
  initialSimulatorState,
  type SimulatorEvent,
  type SimulatorState,
  transitionSimulator,
} from '../../src/simulator-machine.js'

describe("the agent's page effect lives as long as the held run of its session", () => {
  function play(state: SimulatorState, events: readonly SimulatorEvent[]) {
    return events.reduce<{state: SimulatorState; effects: string[]}>(
      (played, event) => {
        const next = transitionSimulator(played.state, event)
        return {state: next.state, effects: [...played.effects, ...next.effects.map((effect) => effect.type)]}
      },
      {state, effects: []},
    )
  }

  const action: readonly SimulatorEvent[] = [
    {type: 'task.started', agent: 'agent', session: 's1'},
    {type: 'task.touched'},
  ]

  it('shows once across the run, outlives a remount of the page, ignores another session and ends when the run lets go, and an action with no run held waits on its timeout', () => {
    const held = play(initialSimulatorState, [{type: 'attached'}, {type: 'run.held', sessionId: 's1'}])
    const acted = play(held.state, [...action, ...action, ...action])

    expect(acted.effects.filter((effect) => effect === 'show')).toEqual(['show'])
    expect(acted.effects).not.toContain('hide')

    const queued = play(acted.state, [
      {type: 'queue.accepted', queueId: 'first'},
      {type: 'queue.accepted', queueId: 'second'},
    ])
    const detached = transitionSimulator(queued.state, {type: 'detached'})
    expect(detached.effects.filter((effect) => effect.type === 'release-queue')).toEqual([
      {type: 'release-queue', queueId: 'first'},
      {type: 'release-queue', queueId: 'second'},
    ])
    const remounted = play(detached.state, [{type: 'attached'}, ...action])
    expect(remounted.state).toMatchObject({status: 'shown', heldSession: 's1'})
    expect(remounted.effects.filter((effect) => effect === 'hide')).toEqual([])

    const other = play(remounted.state, [{type: 'run.released', sessionId: 's2'}])
    expect(other.state.status).toBe('shown')

    const released = play(other.state, [{type: 'run.released', sessionId: 's1'}])
    expect(released.state).toMatchObject({status: 'hiding', heldSession: null})
    expect(released.effects).toContain('hide')

    const unheld = play(released.state, [{type: 'hide.done'}, ...action])
    expect(unheld.effects).toEqual(['unmount-run', 'show', 'start-timeout'])
  })
})
