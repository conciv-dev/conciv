import {describe, expect, it} from 'vitest'
import {WhiteboardChangeFeedMachine} from '../../src/change-feed-machine.js'
import {WhiteboardDrainMachine} from '../../src/drain-machine.js'
import type {PendingRow} from '../../src/rows.js'

describe('the change feed opens even when the events stop while it is opening', () => {
  function playFeed(
    state: WhiteboardChangeFeedMachine.ChangeFeedState,
    events: readonly WhiteboardChangeFeedMachine.ChangeFeedEvent[],
  ) {
    return events.reduce<{
      state: WhiteboardChangeFeedMachine.ChangeFeedState
      effects: WhiteboardChangeFeedMachine.ChangeFeedEffect[]
    }>(
      (played, event) => {
        const next = WhiteboardChangeFeedMachine.transitionChangeFeed(played.state, event)
        return {state: next.state, effects: [...played.effects, ...next.effects]}
      },
      {state, effects: []},
    )
  }

  it('reads the head again, subscribes again, and still reports opened so the tables unblock', () => {
    const start = WhiteboardChangeFeedMachine.startChangeFeed()

    expect(start.effects).toEqual([{type: 'readPosition', attempt: 0}, {type: 'subscribe'}])

    const stopped = playFeed(start.state, [{type: 'streamStopped'}])

    expect(stopped.state).toMatchObject({status: 'opening', attempt: 1})
    expect(stopped.effects).toEqual([{type: 'readPosition', attempt: 1}, {type: 'subscribe'}])

    const stale = playFeed(stopped.state, [{type: 'positionRead', attempt: 0, cursor: 4}])

    expect(stale.effects).toEqual([])

    const read = playFeed(stopped.state, [{type: 'positionRead', attempt: 1, cursor: 7}])

    expect(read.effects).toEqual([{type: 'opened'}, {type: 'readSince', attempt: 2, cursor: 7}])

    const caught = playFeed(read.state, [{type: 'sinceRead', attempt: 2, changes: []}])

    expect(caught.state).toMatchObject({status: 'live', cursor: 7})
  })
})

describe('a pending row whose removal fails is removed again, not treated as drained', () => {
  const row: PendingRow = {id: 'p1', room: 'r1', kind: 'commit', stage: 'live', payload: {}}
  const drained = (state: WhiteboardDrainMachine.DrainState): boolean =>
    WhiteboardDrainMachine.transitionDrain(state, {type: 'seen', rows: [row]}).effects.length === 0

  const reachRemoving = (
    state: WhiteboardDrainMachine.DrainState,
  ): {state: WhiteboardDrainMachine.DrainState; attempt: number} => {
    const seen = WhiteboardDrainMachine.transitionDrain(state, {type: 'seen', rows: [row]})
    const [effect] = seen.effects
    if (effect?.type === 'remove') return {state: seen.state, attempt: effect.attempt}
    const claimed = WhiteboardDrainMachine.transitionDrain(seen.state, {
      type: 'claimed',
      id: row.id,
      attempt: effect?.attempt ?? 0,
      claimed: true,
    })
    const ran = WhiteboardDrainMachine.transitionDrain(claimed.state, {
      type: 'ran',
      id: row.id,
      attempt: effect?.attempt ?? 0,
    })
    const [removal] = ran.effects
    expect(removal).toMatchObject({type: 'remove'})
    return {state: ran.state, attempt: removal?.attempt ?? 0}
  }

  it('retries the removal on the next sighting, gives up after three tries, and never retries a removal that worked', () => {
    const first = reachRemoving(WhiteboardDrainMachine.startDrain().state)
    const failed = WhiteboardDrainMachine.transitionDrain(first.state, {
      type: 'removeFailed',
      id: row.id,
      attempt: first.attempt,
    })

    expect(failed.effects).toEqual([])
    expect(drained(failed.state)).toBe(false)

    const second = reachRemoving(failed.state)
    const third = reachRemoving(
      WhiteboardDrainMachine.transitionDrain(second.state, {type: 'removeFailed', id: row.id, attempt: second.attempt})
        .state,
    )
    const exhausted = WhiteboardDrainMachine.transitionDrain(third.state, {
      type: 'removeFailed',
      id: row.id,
      attempt: third.attempt,
    })

    expect(drained(exhausted.state)).toBe(true)

    const removed = WhiteboardDrainMachine.transitionDrain(first.state, {
      type: 'removed',
      id: row.id,
      attempt: first.attempt,
    })

    expect(drained(removed.state)).toBe(true)
  })
})
