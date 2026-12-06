import type {EvlogError} from 'evlog'
import type {WidgetHistoryWriteOutcome} from '@conciv/protocol/schema/browser-tab'
import type {Stack} from './stack.js'

type Unread = {
  readonly trusted: boolean
  readonly latest: Stack | undefined
  readonly user: boolean
  readonly settled: boolean
}

type HistoryPersistState =
  | ({readonly type: 'waiting-trust'} & Unread)
  | ({readonly type: 'reading'} & Unread)
  | {readonly type: 'idle'; readonly trusted: boolean; readonly pending: Stack | undefined}
  | {readonly type: 'writing'; readonly trusted: boolean; readonly sending: Stack; readonly pending: Stack | undefined}
  | {readonly type: 'stale'}
  | {readonly type: 'closing'; readonly pending: Stack}
  | {readonly type: 'closed'}

export type HistoryPersistEvent =
  | {readonly type: 'trusted'}
  | {readonly type: 'checking'}
  | {readonly type: 'untrusted'}
  | {readonly type: 'read-done'; readonly stack: Stack | undefined}
  | {readonly type: 'read-failed'; readonly error: EvlogError}
  | {readonly type: 'changed'; readonly stack: Stack; readonly user: boolean}
  | {readonly type: 'write-done'; readonly outcome: WidgetHistoryWriteOutcome}
  | {readonly type: 'write-failed'; readonly error: EvlogError}
  | {readonly type: 'left'}
  | {readonly type: 'disposed'}

export type HistoryPersistEffect =
  | {readonly type: 'read'}
  | {readonly type: 'restore'; readonly stack: Stack}
  | {readonly type: 'write'; readonly stack: Stack}
  | {readonly type: 'log'; readonly error: EvlogError}
  | {readonly type: 'settled'}

export type HistoryPersistTransition = {
  readonly state: HistoryPersistState
  readonly effects: readonly HistoryPersistEffect[]
}

type UnreadState = Extract<HistoryPersistState, {type: 'waiting-trust' | 'reading'}>
type IdleState = Extract<HistoryPersistState, {type: 'idle'}>
type WritingState = Extract<HistoryPersistState, {type: 'writing'}>
type ClosingState = Extract<HistoryPersistState, {type: 'closing'}>

export function startHistoryPersist(): HistoryPersistTransition {
  return {state: {type: 'waiting-trust', trusted: false, latest: undefined, user: false, settled: false}, effects: []}
}

function read(from: Unread): HistoryPersistTransition {
  return {state: {type: 'reading', ...from}, effects: [{type: 'read'}]}
}

function send(trusted: boolean, stack: Stack | undefined): HistoryPersistTransition {
  if (stack === undefined || !trusted) return {state: {type: 'idle', trusted, pending: stack}, effects: []}
  return {state: {type: 'writing', trusted, sending: stack, pending: undefined}, effects: [{type: 'write', stack}]}
}

function unread(state: UnreadState): Unread {
  return {trusted: state.trusted, latest: state.latest, user: state.user, settled: state.settled}
}

function seen(state: UnreadState, event: Extract<HistoryPersistEvent, {type: 'changed'}>): Unread {
  return {...unread(state), latest: event.stack, user: state.user || event.user}
}

function settling(state: UnreadState): readonly HistoryPersistEffect[] {
  return state.settled ? [] : [{type: 'settled'}]
}

function distrusted(event: HistoryPersistEvent): boolean {
  return event.type === 'checking' || event.type === 'untrusted'
}

function afterWaiting(
  state: Extract<HistoryPersistState, {type: 'waiting-trust'}>,
  event: HistoryPersistEvent,
): HistoryPersistTransition {
  if (event.type === 'trusted') return read({...unread(state), trusted: true})
  if (event.type === 'checking') return {state: {...state, trusted: false}, effects: []}
  if (event.type === 'untrusted') return {state: {...state, trusted: false, settled: true}, effects: settling(state)}
  if (event.type === 'changed') {
    const next = seen(state, event)
    return next.trusted ? read(next) : {state: {type: 'waiting-trust', ...next}, effects: []}
  }
  if (event.type === 'left' && state.trusted) return read(unread(state))
  return {state, effects: []}
}

function afterReading(
  state: Extract<HistoryPersistState, {type: 'reading'}>,
  event: HistoryPersistEvent,
): HistoryPersistTransition {
  if (event.type === 'trusted' || distrusted(event))
    return {state: {...state, trusted: event.type === 'trusted'}, effects: []}
  if (event.type === 'changed') return {state: {type: 'reading', ...seen(state, event)}, effects: []}
  if (event.type === 'read-failed')
    return {
      state: {type: 'waiting-trust', ...unread(state), settled: true},
      effects: [{type: 'log', error: event.error}, ...settling(state)],
    }
  if (event.type !== 'read-done') return {state, effects: []}
  if (state.user || state.settled || event.stack === undefined) {
    const sent = send(state.trusted, state.latest)
    return {state: sent.state, effects: [...sent.effects, ...settling(state)]}
  }
  return {
    state: {type: 'idle', trusted: state.trusted, pending: undefined},
    effects: [{type: 'restore', stack: event.stack}, ...settling(state)],
  }
}

function afterIdle(state: IdleState, event: HistoryPersistEvent): HistoryPersistTransition {
  if (event.type === 'changed') return send(state.trusted, event.stack)
  if (event.type === 'trusted') return send(true, state.pending)
  if (distrusted(event)) return {state: {...state, trusted: false}, effects: []}
  if (event.type === 'left') return send(state.trusted, state.pending)
  return {state, effects: []}
}

function afterWritten(state: WritingState, outcome: WidgetHistoryWriteOutcome): HistoryPersistTransition {
  if (outcome === 'written') return send(state.trusted, state.pending)
  if (outcome === 'taken') return {state: {type: 'stale'}, effects: []}
  const gone: Unread = {trusted: state.trusted, latest: state.pending ?? state.sending, user: false, settled: true}
  return gone.trusted ? read(gone) : {state: {type: 'waiting-trust', ...gone}, effects: []}
}

function afterWriting(state: WritingState, event: HistoryPersistEvent): HistoryPersistTransition {
  if (event.type === 'changed') return {state: {...state, pending: event.stack}, effects: []}
  if (event.type === 'trusted' || distrusted(event))
    return {state: {...state, trusted: event.type === 'trusted'}, effects: []}
  if (event.type === 'write-done') return afterWritten(state, event.outcome)
  if (event.type === 'write-failed')
    return {
      state: {type: 'idle', trusted: state.trusted, pending: state.pending ?? state.sending},
      effects: [{type: 'log', error: event.error}],
    }
  return {state, effects: []}
}

function close(pending: Stack | undefined): HistoryPersistTransition {
  return {state: {type: 'closed'}, effects: pending === undefined ? [] : [{type: 'write', stack: pending}]}
}

function dispose(state: HistoryPersistState): HistoryPersistTransition {
  if (state.type === 'writing' && state.pending !== undefined)
    return {state: {type: 'closing', pending: state.pending}, effects: []}
  return close(state.type === 'idle' ? state.pending : undefined)
}

function afterClosing(state: ClosingState, event: HistoryPersistEvent): HistoryPersistTransition {
  if (event.type === 'write-done') return close(event.outcome === 'written' ? state.pending : undefined)
  if (event.type === 'write-failed') return close(state.pending)
  return {state, effects: []}
}

export function transitionHistoryPersist(
  state: HistoryPersistState,
  event: HistoryPersistEvent,
): HistoryPersistTransition {
  if (state.type === 'closed') return {state, effects: []}
  if (state.type === 'closing') return afterClosing(state, event)
  if (event.type === 'disposed') return dispose(state)
  if (state.type === 'waiting-trust') return afterWaiting(state, event)
  if (state.type === 'reading') return afterReading(state, event)
  if (state.type === 'idle') return afterIdle(state, event)
  if (state.type === 'writing') return afterWriting(state, event)
  return {state, effects: []}
}
