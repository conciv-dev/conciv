import {assert, describe, expect, it} from 'vitest'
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

    const reconnected = playFeed(read.state, [{type: 'connected'}])
    expect(reconnected.effects).toEqual([{type: 'readSince', attempt: 2, cursor: 7}])

    const changes: WhiteboardChangeFeedMachine.FeedChange[] = [
      {table: 'comments', key: 'c1', type: 'upsert', cursor: 8},
    ]
    const superseded = playFeed(reconnected.state, [{type: 'sinceRead', attempt: 1, changes}])
    expect(superseded.effects).toEqual([])
    expect(superseded.state).toBe(reconnected.state)

    const caught = playFeed(superseded.state, [{type: 'sinceRead', attempt: 2, changes}])
    expect(caught.effects).toEqual([{type: 'route', changes}])
    expect(caught.state).toMatchObject({status: 'live', cursor: 8})

    const dropped = playFeed(caught.state, [{type: 'streamStopped'}])

    expect(dropped.state).toMatchObject({status: 'reloading', attempt: 3})
    expect(dropped.effects).toEqual([{type: 'readPosition', attempt: 3}])
  })
})

describe('a pending row whose removal fails waits for its own retry', () => {
  const row: PendingRow = {id: 'p1', room: 'r1', kind: 'commit', stage: 'live', payload: {}}
  const {transitionDrain} = WhiteboardDrainMachine

  const reachRemoving = () => {
    const seen = transitionDrain(WhiteboardDrainMachine.startDrain().state, {type: 'seen', rows: [row]})
    const [effect] = seen.effects
    assert(effect?.type === 'claim')
    const {attempt} = effect
    const claimed = transitionDrain(seen.state, {type: 'claimed', id: row.id, attempt, claimed: true})
    const ran = transitionDrain(claimed.state, {type: 'ran', id: row.id, attempt})
    expect(ran.effects).toEqual([{type: 'remove', attempt, row}])
    return {state: ran.state, attempt}
  }

  const failRemoval = (
    state: WhiteboardDrainMachine.DrainState,
    attempt: number,
  ): {state: WhiteboardDrainMachine.DrainState; effects: readonly WhiteboardDrainMachine.DrainEffect[]} =>
    transitionDrain(state, {type: 'removeFailed', id: row.id, attempt})

  it('schedules its own next removal, ignores a stale or duplicate wake-up, and leaves the row behind after three tries', () => {
    const first = reachRemoving()
    const failed = failRemoval(first.state, first.attempt)

    expect(failed.effects).toEqual([{type: 'removeLater', attempt: first.attempt, row}])
    const other = {...row, id: 'p2'}
    const seen = transitionDrain(failed.state, {type: 'seen', rows: [row, other]})
    expect(seen.effects).toEqual([{type: 'claim', row: other, attempt: expect.any(Number)}])
    const repeated = transitionDrain(seen.state, {type: 'seen', rows: [row, other]})
    expect(repeated.effects).toEqual([])
    expect(repeated.state).toBe(seen.state)

    const stale = transitionDrain(repeated.state, {
      type: 'removeAgain',
      id: row.id,
      attempt: first.attempt + 10,
    })

    expect(stale.effects).toEqual([])

    const woken = transitionDrain(stale.state, {
      type: 'removeAgain',
      id: row.id,
      attempt: first.attempt,
    })
    const [second] = woken.effects

    assert(second?.type === 'remove')
    expect(second.row).toEqual(row)
    expect(transitionDrain(woken.state, {type: 'removeAgain', id: row.id, attempt: first.attempt}).effects).toEqual([])
    expect(transitionDrain(woken.state, {type: 'seen', rows: [row]}).effects).toEqual([])

    const again = failRemoval(woken.state, second.attempt)
    expect(again.effects).toEqual([{type: 'removeLater', attempt: second.attempt, row}])
    const third = transitionDrain(again.state, {
      type: 'removeAgain',
      id: row.id,
      attempt: second.attempt,
    })
    const [last] = third.effects
    assert(last?.type === 'remove')
    const exhausted = failRemoval(third.state, last.attempt)

    expect(exhausted.effects).toEqual([{type: 'givenUp', attempt: last.attempt, row}])
    expect(transitionDrain(exhausted.state, {type: 'seen', rows: [row]}).effects).toEqual([])

    const removed = transitionDrain(first.state, {
      type: 'removed',
      id: row.id,
      attempt: first.attempt,
    })

    expect(removed.effects).toEqual([])
    expect(transitionDrain(removed.state, {type: 'seen', rows: [row]}).effects).toEqual([])
  })
})
