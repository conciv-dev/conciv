import {describe, expect, it} from 'vitest'
import {
  initialSimulatorState,
  transitionSimulator,
  type SimulatorEvent,
  type SimulatorState,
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

    const remounted = play(acted.state, [{type: 'detached'}, {type: 'attached'}, ...action])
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
