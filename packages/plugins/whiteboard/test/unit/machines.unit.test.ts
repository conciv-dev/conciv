import {describe, expect, it} from 'vitest'
import {WhiteboardChangeFeedMachine} from '../../src/change-feed-machine.js'
import {WhiteboardDrainMachine} from '../../src/drain-machine.js'
import type {PendingRow} from '../../src/rows.js'

describe('a stopped subscription reopens the feed without restarting the head read', () => {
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

  it('subscribes again, leaves the outstanding read alone, and still reports opened so the tables unblock', () => {
    const start = WhiteboardChangeFeedMachine.startChangeFeed()

    expect(start.effects).toEqual([{type: 'readPosition', attempt: 0}, {type: 'subscribe'}])

    const stopped = playFeed(start.state, [{type: 'streamStopped'}, {type: 'streamStopped'}])

    expect(stopped.state).toMatchObject({status: 'opening', attempt: 0})
    expect(stopped.effects).toEqual([{type: 'subscribe'}, {type: 'subscribe'}])

    const stale = playFeed(stopped.state, [{type: 'positionRead', attempt: 1, cursor: 4}])

    expect(stale.effects).toEqual([])

    const read = playFeed(stopped.state, [{type: 'positionRead', attempt: 0, cursor: 7}])

    expect(read.effects).toEqual([{type: 'opened'}, {type: 'readSince', attempt: 1, cursor: 7}])

    const caught = playFeed(read.state, [{type: 'sinceRead', attempt: 1, changes: []}])

    expect(caught.state).toMatchObject({status: 'live', cursor: 7})

    const dropped = playFeed(caught.state, [{type: 'streamStopped'}])

    expect(dropped.state).toMatchObject({status: 'reloading', attempt: 2})
    expect(dropped.effects).toEqual([{type: 'readPosition', attempt: 2}])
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

  const failRemoval = (
    state: WhiteboardDrainMachine.DrainState,
    attempt: number,
  ): {state: WhiteboardDrainMachine.DrainState; effects: readonly WhiteboardDrainMachine.DrainEffect[]} =>
    WhiteboardDrainMachine.transitionDrain(state, {type: 'removeFailed', id: row.id, attempt})

  it('schedules its own next removal, ignores a stale or duplicate wake-up, and leaves the row behind after three tries', () => {
    const first = reachRemoving(WhiteboardDrainMachine.startDrain().state)
    const failed = failRemoval(first.state, first.attempt)

    expect(failed.effects).toEqual([{type: 'removeLater', attempt: first.attempt, row}])
    expect(drained(failed.state)).toBe(false)

    const stale = WhiteboardDrainMachine.transitionDrain(failed.state, {
      type: 'removeAgain',
      id: row.id,
      attempt: first.attempt + 10,
    })

    expect(stale.effects).toEqual([])

    const woken = WhiteboardDrainMachine.transitionDrain(failed.state, {
      type: 'removeAgain',
      id: row.id,
      attempt: first.attempt,
    })
    const [second] = woken.effects

    expect(second).toMatchObject({type: 'remove', row})
    expect(
      WhiteboardDrainMachine.transitionDrain(woken.state, {type: 'removeAgain', id: row.id, attempt: first.attempt})
        .effects,
    ).toEqual([])
    expect(drained(woken.state)).toBe(true)

    const sighted = reachRemoving(failed.state)

    expect(
      WhiteboardDrainMachine.transitionDrain(sighted.state, {type: 'removeAgain', id: row.id, attempt: first.attempt})
        .effects,
    ).toEqual([])

    const third = WhiteboardDrainMachine.transitionDrain(failRemoval(woken.state, second?.attempt ?? 0).state, {
      type: 'removeAgain',
      id: row.id,
      attempt: second?.attempt ?? 0,
    })
    const [last] = third.effects
    const exhausted = failRemoval(third.state, last?.attempt ?? 0)

    expect(exhausted.effects).toEqual([{type: 'givenUp', attempt: last?.attempt ?? 0, row}])
    expect(drained(exhausted.state)).toBe(true)

    const removed = WhiteboardDrainMachine.transitionDrain(first.state, {
      type: 'removed',
      id: row.id,
      attempt: first.attempt,
    })

    expect(removed.effects).toEqual([])
    expect(drained(removed.state)).toBe(true)
  })
})
