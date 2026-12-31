import {describe, expect, it} from 'vitest'
import {
  type ConnectionEvent,
  createConnectionState,
  defaultEngineConnectionTimings,
  type PageEvent,
  reconnectDelay,
  REVOKED_SOCKET_CLOSE_CODE,
  transitionConnection,
  transitionPage,
} from '../../src/connection/engine-connection-machine.js'

describe('the connection machine', () => {
  const timings = {
    ...defaultEngineConnectionTimings,
    reconnectMinDelayMs: 100,
    reconnectMaxDelayMs: 300,
    reconnectDelayGrowth: 2,
  }

  it('a page with no login is untrusted, a login trusts it, and a refused login revokes it', () => {
    const start = createConnectionState(undefined)
    expect(start).toMatchObject({trust: 'checking', socket: 'closed'})

    const untrusted = transitionConnection(start, {type: 'trust-refused', token: ''})
    expect(untrusted.effects).toEqual([
      {type: 'forget-token', token: ''},
      {type: 'publish', signal: {type: 'status', status: 'untrusted', previous: 'checking'}},
    ])

    const trusted = transitionConnection(untrusted.state, {type: 'trusted', token: 'token-a'})
    expect(trusted.effects).toEqual([
      {type: 'store-token', token: 'token-a'},
      {type: 'publish', signal: {type: 'status', status: 'trusted', previous: 'untrusted'}},
    ])

    const lateRefusal = transitionConnection(trusted.state, {type: 'unauthorized', token: 'token-old'})
    expect(lateRefusal).toEqual({state: trusted.state, effects: []})

    const revoked = transitionConnection(trusted.state, {type: 'unauthorized', token: 'token-a'})
    expect(revoked.effects).toEqual([
      {type: 'forget-token', token: 'token-a'},
      {type: 'publish', signal: {type: 'status', status: 'revoked', previous: 'trusted'}},
    ])
    expect(revoked.state).toMatchObject({trust: 'revoked', token: undefined})
  })

  it.each([
    [0, 0],
    [1, 100],
    [2, 200],
    [3, 300],
    [8, 300],
  ])('after %i failed tries the next try waits %i ms', (retries, delayMs) => {
    expect(reconnectDelay(retries, timings)).toBe(delayMs)
  })

  it('a socket that closed asks the health route before it opens again, waits longer each time the engine stays unreachable, starts over once it stayed open, and a hidden tab tries nothing until it is shown', () => {
    const called = transitionConnection(createConnectionState('token-a', timings), {type: 'socket-needed'})
    expect(called.effects).toEqual([{type: 'schedule-retry', attempt: 1, delayMs: 0}])

    const connecting = transitionConnection(called.state, {type: 'retry-due', attempt: 1})
    expect(connecting.effects).toEqual([{type: 'open-socket', attempt: 1}])

    const firstClose = transitionConnection(connecting.state, {type: 'socket-closed', attempt: 1, code: 1006})
    expect(firstClose.effects).toEqual([
      {type: 'schedule-retry', attempt: 2, delayMs: 100},
      {type: 'publish', signal: {type: 'reachable', reachable: false}},
    ])

    const secondProbing = transitionConnection(firstClose.state, {type: 'retry-due', attempt: 2})
    expect(secondProbing.effects).toEqual([{type: 'check-health', attempt: 2}])
    const secondUnanswered = transitionConnection(secondProbing.state, {type: 'health-unanswered', attempt: 2})
    expect(secondUnanswered.effects).toEqual([{type: 'schedule-retry', attempt: 3, delayMs: 200}])
    expect(transitionConnection(secondUnanswered.state, {type: 'health-answered', attempt: 2}).effects).toEqual([])

    const thirdProbing = transitionConnection(secondUnanswered.state, {type: 'retry-due', attempt: 3})
    const thirdConnecting = transitionConnection(thirdProbing.state, {type: 'health-answered', attempt: 3})
    expect(thirdConnecting.effects).toEqual([{type: 'open-socket', attempt: 3}])
    const opened = transitionConnection(thirdConnecting.state, {type: 'socket-opened', attempt: 3})
    expect(opened.effects).toEqual([
      {type: 'send-trust-frame', token: 'token-a'},
      {type: 'schedule-uptime', attempt: 3},
      {type: 'publish', signal: {type: 'reachable', reachable: true}},
    ])

    const stayedOpen = transitionConnection(opened.state, {type: 'uptime-reached', attempt: 3})
    expect(stayedOpen.effects).toEqual([])

    const closedAfterUptime = transitionConnection(stayedOpen.state, {type: 'socket-closed', attempt: 3, code: 1006})
    expect(closedAfterUptime.effects).toEqual([
      {type: 'schedule-retry', attempt: 4, delayMs: 100},
      {type: 'publish', signal: {type: 'reachable', reachable: false}},
    ])

    const hiddenWhileWaiting = transitionPage(
      {connection: closedAfterUptime.state, visible: true},
      {type: 'page-hidden'},
    )
    expect(hiddenWhileWaiting).toMatchObject({effects: [], state: {connection: {socket: 'waiting', attempt: 5}}})
    expect(transitionPage(hiddenWhileWaiting.state, {type: 'retry-due', attempt: 4}).effects).toEqual([])
    expect(transitionPage(hiddenWhileWaiting.state, {type: 'retry-due', attempt: 5}).effects).toEqual([])
    expect(transitionPage(hiddenWhileWaiting.state, {type: 'socket-needed'}).effects).toEqual([])

    const shown = transitionPage(hiddenWhileWaiting.state, {type: 'page-visible'})
    expect(shown.effects).toEqual([{type: 'schedule-retry', attempt: 6, delayMs: 0}])

    const probingAgain = transitionPage(shown.state, {type: 'retry-due', attempt: 6})
    const connectingAgain = transitionPage(probingAgain.state, {type: 'health-answered', attempt: 6})
    const hiddenWhileConnecting = transitionPage(connectingAgain.state, {type: 'page-hidden'})
    expect(hiddenWhileConnecting.effects).toEqual([{type: 'close-socket'}])
    expect(transitionPage(hiddenWhileConnecting.state, {type: 'socket-opened', attempt: 6}).effects).toEqual([])

    const toHiddenOpen: PageEvent[] = [
      {type: 'page-visible'},
      {type: 'retry-due', attempt: 8},
      {type: 'health-answered', attempt: 8},
      {type: 'socket-opened', attempt: 8},
      {type: 'page-hidden'},
    ]
    const hiddenOpen = toHiddenOpen.reduce(
      (state, event) => transitionPage(state, event).state,
      hiddenWhileConnecting.state,
    )
    expect(hiddenOpen.connection).toMatchObject({socket: 'open', attempt: 8})

    const droppedWhileHidden = transitionPage(hiddenOpen, {type: 'socket-closed', attempt: 8, code: 1006})
    expect(droppedWhileHidden.effects).toEqual([{type: 'publish', signal: {type: 'reachable', reachable: false}}])
    expect(transitionPage(droppedWhileHidden.state, {type: 'page-visible'}).effects).toEqual([
      {type: 'schedule-retry', attempt: 10, delayMs: 0},
    ])
    const disposed = transitionPage(hiddenOpen, {type: 'disposed'})
    expect(disposed.state.connection).toMatchObject({socket: 'disposed', trust: 'unreachable'})
    expect(disposed.effects).toContainEqual({type: 'close-socket'})
    expect(transitionPage(disposed.state, {type: 'page-visible'}).effects).toEqual([])
    expect(transitionPage(disposed.state, {type: 'socket-closed', attempt: 8, code: 1006}).effects).toEqual([])
  })

  it('Retry from unreachable starts the wait over, drops an attempt that hangs and checks trust again, which a trusted answer settles and a late timeout leaves alone', () => {
    const failing: ConnectionEvent[] = [
      {type: 'socket-needed'},
      {type: 'retry-due', attempt: 1},
      {type: 'socket-opened', attempt: 1},
      {type: 'trust-unanswered'},
      {type: 'socket-closed', attempt: 1, code: 1006},
      {type: 'retry-due', attempt: 2},
      {type: 'health-unanswered', attempt: 2},
    ]
    const waiting = failing.reduce(
      (state, event) => transitionConnection(state, event).state,
      createConnectionState(undefined, timings),
    )
    expect(waiting).toMatchObject({trust: 'unreachable', socket: 'waiting', attempt: 3})

    const retried = transitionConnection(waiting, {type: 'reset-requested'})
    expect(retried.effects).toEqual([{type: 'schedule-retry', attempt: 4, delayMs: 0}])

    const staleTimer = transitionConnection(retried.state, {type: 'retry-due', attempt: 3})
    expect(staleTimer.effects).toEqual([])

    const probing = transitionConnection(staleTimer.state, {type: 'retry-due', attempt: 4})
    expect(probing.effects).toEqual([{type: 'check-health', attempt: 4}])
    const connecting = transitionConnection(probing.state, {type: 'health-answered', attempt: 4})
    const closed = transitionConnection(connecting.state, {type: 'socket-closed', attempt: 4, code: 1006})
    expect(closed.effects).toEqual([
      {type: 'schedule-retry', attempt: 5, delayMs: 100},
      {type: 'publish', signal: {type: 'reachable', reachable: false}},
    ])

    const hangingCheck = transitionConnection(closed.state, {type: 'retry-due', attempt: 5})
    const retriedWhileChecking = transitionConnection(hangingCheck.state, {type: 'reset-requested'})
    expect(retriedWhileChecking.effects).toEqual([
      {type: 'close-socket'},
      {type: 'schedule-retry', attempt: 6, delayMs: 0},
    ])
    expect(transitionConnection(retriedWhileChecking.state, {type: 'health-answered', attempt: 5}).effects).toEqual([])

    const toHanging: ConnectionEvent[] = [
      {type: 'retry-due', attempt: 6},
      {type: 'health-answered', attempt: 6},
    ]
    const hanging = toHanging.reduce(
      (state, event) => transitionConnection(state, event).state,
      retriedWhileChecking.state,
    )
    const retriedWhileHanging = transitionConnection(hanging, {type: 'reset-requested'})
    expect(retriedWhileHanging.effects).toEqual([
      {type: 'close-socket'},
      {type: 'schedule-retry', attempt: 7, delayMs: 0},
      {type: 'publish', signal: {type: 'reachable', reachable: false}},
    ])

    const toReconnecting: ConnectionEvent[] = [
      {type: 'retry-due', attempt: 7},
      {type: 'health-answered', attempt: 7},
    ]
    const reconnecting = toReconnecting.reduce(
      (state, event) => transitionConnection(state, event).state,
      retriedWhileHanging.state,
    )
    const reopened = transitionConnection(reconnecting, {type: 'socket-opened', attempt: 7})
    expect(reopened.effects).toEqual([
      {type: 'send-trust-frame', token: undefined},
      {type: 'schedule-uptime', attempt: 7},
      {type: 'publish', signal: {type: 'reachable', reachable: true}},
      {type: 'ask-trust'},
    ])

    const trusted = transitionConnection(reopened.state, {type: 'trusted', token: 'token-a'})
    expect(trusted.effects).toEqual([
      {type: 'store-token', token: 'token-a'},
      {type: 'publish', signal: {type: 'status', status: 'trusted', previous: 'unreachable'}},
    ])
    expect(transitionConnection(trusted.state, {type: 'trust-unanswered'})).toEqual({
      state: trusted.state,
      effects: [],
    })
  })

  it('a socket closed for a revoked login is not opened again and the page is revoked, and one the engine closes going away is opened again only on Retry or when the page is shown again', () => {
    const toTrusted: ConnectionEvent[] = [
      {type: 'socket-needed'},
      {type: 'retry-due', attempt: 1},
      {type: 'socket-opened', attempt: 1},
      {type: 'trusted', token: 'token-a'},
    ]
    const trusted = toTrusted.reduce(
      (state, event) => transitionConnection(state, event).state,
      createConnectionState(undefined, timings),
    )

    const closed = transitionConnection(trusted, {type: 'socket-closed', attempt: 1, code: REVOKED_SOCKET_CLOSE_CODE})
    expect(closed.effects).toEqual([
      {type: 'forget-token', token: 'token-a'},
      {type: 'publish', signal: {type: 'status', status: 'revoked', previous: 'trusted'}},
    ])
    expect(closed.state).toMatchObject({socket: 'closed', trust: 'revoked', token: undefined})

    const goingAway = transitionPage(
      {connection: trusted, visible: true},
      {type: 'socket-closed', attempt: 1, code: 1001},
    )
    expect(goingAway.effects).toEqual([{type: 'publish', signal: {type: 'reachable', reachable: false}}])
    expect(goingAway.state.connection).toMatchObject({socket: 'waiting', trust: 'trusted', attempt: 2})
    expect(transitionPage(goingAway.state, {type: 'socket-needed'}).effects).toEqual([])
    expect(transitionPage(goingAway.state, {type: 'reset-requested'}).effects).toEqual([
      {type: 'schedule-retry', attempt: 3, delayMs: 0},
    ])

    const hidden = transitionPage(goingAway.state, {type: 'page-hidden'})
    expect(hidden.effects).toEqual([])
    expect(transitionPage(hidden.state, {type: 'page-visible'}).effects).toEqual([
      {type: 'schedule-retry', attempt: 4, delayMs: 0},
    ])
  })

  it("a stalled socket is closed and opened again, the old socket's events are ignored, and an event stream the engine ends backs off", () => {
    const toOpen: ConnectionEvent[] = [
      {type: 'socket-needed'},
      {type: 'retry-due', attempt: 1},
      {type: 'socket-opened', attempt: 1},
    ]
    const open = toOpen.reduce(
      (state, event) => transitionConnection(state, event).state,
      createConnectionState('token-a', timings),
    )

    const stalled = transitionConnection(open, {type: 'stalled'})
    expect(stalled.effects).toEqual([
      {type: 'close-socket'},
      {type: 'schedule-retry', attempt: 2, delayMs: 0},
      {type: 'publish', signal: {type: 'reachable', reachable: false}},
    ])
    expect(transitionConnection(stalled.state, {type: 'stalled'})).toEqual({state: stalled.state, effects: []})

    expect(transitionConnection(stalled.state, {type: 'socket-opened', attempt: 1})).toEqual({
      state: stalled.state,
      effects: [],
    })
    expect(transitionConnection(stalled.state, {type: 'socket-closed', attempt: 1, code: 1006})).toEqual({
      state: stalled.state,
      effects: [],
    })
    expect(transitionConnection(stalled.state, {type: 'retry-due', attempt: 1})).toEqual({
      state: stalled.state,
      effects: [],
    })
    expect(transitionConnection(stalled.state, {type: 'uptime-reached', attempt: 1})).toEqual({
      state: stalled.state,
      effects: [],
    })

    expect(transitionConnection(stalled.state, {type: 'retry-due', attempt: 2}).effects).toEqual([
      {type: 'check-health', attempt: 2},
    ])

    const opened = (state: typeof open, attempt: number) => {
      const steps: ConnectionEvent[] = [
        {type: 'retry-due', attempt},
        {type: 'health-answered', attempt},
        {type: 'socket-opened', attempt},
      ]
      return steps.reduce((held, event) => transitionConnection(held, event).state, state)
    }
    const ended = (attempt: number, delayMs: number) => [
      {type: 'close-socket'},
      {type: 'schedule-retry', attempt, delayMs},
      {type: 'publish', signal: {type: 'reachable', reachable: false}},
    ]
    const first = transitionConnection(opened(stalled.state, 2), {type: 'stream-ended'})
    expect(first.effects).toEqual(ended(3, 100))
    const second = transitionConnection(opened(first.state, 3), {type: 'stream-ended'})
    expect(second.effects).toEqual(ended(4, 200))
    const steady = transitionConnection(opened(second.state, 4), {type: 'uptime-reached', attempt: 4}).state
    expect(transitionConnection(steady, {type: 'stream-ended'}).effects).toEqual(ended(5, 100))
    expect(transitionConnection(stalled.state, {type: 'stream-ended'})).toEqual({state: stalled.state, effects: []})
  })
})
