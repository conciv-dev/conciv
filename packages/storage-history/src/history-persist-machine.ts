import type {EvlogError} from 'evlog'
import type {Stack} from './stack.js'

type Unread = {readonly trusted: boolean; readonly latest: Stack | undefined; readonly user: boolean}

type HistoryPersistState =
  | ({readonly type: 'waiting-trust'} & Unread)
  | ({readonly type: 'reading'} & Unread)
  | {readonly type: 'idle'; readonly trusted: boolean; readonly pending: Stack | undefined}
  | {readonly type: 'writing'; readonly trusted: boolean; readonly sending: Stack; readonly pending: Stack | undefined}
  | {readonly type: 'stale'}
  | {readonly type: 'closed'}

export type HistoryPersistEvent =
  | {readonly type: 'trusted'}
  | {readonly type: 'untrusted'}
  | {readonly type: 'read-done'; readonly stack: Stack | undefined}
  | {readonly type: 'read-failed'; readonly error: EvlogError}
  | {readonly type: 'changed'; readonly stack: Stack; readonly user: boolean}
  | {readonly type: 'write-done'; readonly applied: boolean}
  | {readonly type: 'write-failed'; readonly error: EvlogError}
  | {readonly type: 'left'}
  | {readonly type: 'disposed'}

export type HistoryPersistEffect =
  | {readonly type: 'read'}
  | {readonly type: 'restore'; readonly stack: Stack}
  | {readonly type: 'write'; readonly stack: Stack}
  | {readonly type: 'log'; readonly error: EvlogError}

export type HistoryPersistTransition = {
  readonly state: HistoryPersistState
  readonly effects: readonly HistoryPersistEffect[]
}

type UnreadState = Extract<HistoryPersistState, {type: 'waiting-trust' | 'reading'}>
type IdleState = Extract<HistoryPersistState, {type: 'idle'}>
type WritingState = Extract<HistoryPersistState, {type: 'writing'}>

export function startHistoryPersist(): HistoryPersistTransition {
  return {state: {type: 'waiting-trust', trusted: false, latest: undefined, user: false}, effects: []}
}

function read(from: Unread): HistoryPersistTransition {
  return {state: {type: 'reading', ...from}, effects: [{type: 'read'}]}
}

function send(trusted: boolean, stack: Stack | undefined): HistoryPersistTransition {
  if (stack === undefined || !trusted) return {state: {type: 'idle', trusted, pending: stack}, effects: []}
  return {state: {type: 'writing', trusted, sending: stack, pending: undefined}, effects: [{type: 'write', stack}]}
}

function unread(state: UnreadState): Unread {
  return {trusted: state.trusted, latest: state.latest, user: state.user}
}

function seen(state: UnreadState, event: Extract<HistoryPersistEvent, {type: 'changed'}>): Unread {
  return {trusted: state.trusted, latest: event.stack, user: state.user || event.user}
}

function afterWaiting(
  state: Extract<HistoryPersistState, {type: 'waiting-trust'}>,
  event: HistoryPersistEvent,
): HistoryPersistTransition {
  if (event.type === 'trusted') return read({...unread(state), trusted: true})
  if (event.type === 'untrusted') return {state: {...state, trusted: false}, effects: []}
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
  if (event.type === 'trusted' || event.type === 'untrusted')
    return {state: {...state, trusted: event.type === 'trusted'}, effects: []}
  if (event.type === 'changed') return {state: {type: 'reading', ...seen(state, event)}, effects: []}
  if (event.type === 'read-failed')
    return {state: {type: 'waiting-trust', ...unread(state)}, effects: [{type: 'log', error: event.error}]}
  if (event.type !== 'read-done') return {state, effects: []}
  if (state.user || event.stack === undefined) return send(state.trusted, state.latest)
  return {
    state: {type: 'idle', trusted: state.trusted, pending: undefined},
    effects: [{type: 'restore', stack: event.stack}],
  }
}

function afterIdle(state: IdleState, event: HistoryPersistEvent): HistoryPersistTransition {
  if (event.type === 'changed') return send(state.trusted, event.stack)
  if (event.type === 'trusted') return send(true, state.pending)
  if (event.type === 'untrusted') return {state: {...state, trusted: false}, effects: []}
  if (event.type === 'left') return send(state.trusted, state.pending)
  return {state, effects: []}
}

function afterWriting(state: WritingState, event: HistoryPersistEvent): HistoryPersistTransition {
  if (event.type === 'changed') return {state: {...state, pending: event.stack}, effects: []}
  if (event.type === 'trusted' || event.type === 'untrusted')
    return {state: {...state, trusted: event.type === 'trusted'}, effects: []}
  if (event.type === 'write-done')
    return event.applied ? send(state.trusted, state.pending) : {state: {type: 'stale'}, effects: []}
  if (event.type === 'write-failed')
    return {
      state: {type: 'idle', trusted: state.trusted, pending: state.pending ?? state.sending},
      effects: [{type: 'log', error: event.error}],
    }
  return {state, effects: []}
}

function dispose(state: HistoryPersistState): HistoryPersistTransition {
  const pending = state.type === 'idle' || state.type === 'writing' ? state.pending : undefined
  return {state: {type: 'closed'}, effects: pending === undefined ? [] : [{type: 'write', stack: pending}]}
}

export function transitionHistoryPersist(
  state: HistoryPersistState,
  event: HistoryPersistEvent,
): HistoryPersistTransition {
  if (state.type === 'closed') return {state, effects: []}
  if (event.type === 'disposed') return dispose(state)
  if (state.type === 'waiting-trust') return afterWaiting(state, event)
  if (state.type === 'reading') return afterReading(state, event)
  if (state.type === 'idle') return afterIdle(state, event)
  if (state.type === 'writing') return afterWriting(state, event)
  return {state, effects: []}
}
