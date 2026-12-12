import type {EvlogError} from 'evlog'
import type {WidgetHistoryAppendOutcome} from '@conciv/protocol/schema/browser-tab'
import type {Stack} from './stack.js'

type Unread = {
  readonly trusted: boolean
  readonly latest: Stack | undefined
  readonly user: boolean
  readonly settled: boolean
  readonly readAgain: boolean
}

type Held = {readonly base: Stack | undefined; readonly appends: number; readonly readAgain: boolean}

type Sent = Held & {readonly sending: Stack}

export const REBUILD_AFTER_APPENDS = 50

type HistoryPersistState =
  | ({readonly type: 'waiting-trust'} & Unread)
  | ({readonly type: 'reading'} & Unread)
  | ({readonly type: 'idle'; readonly trusted: boolean; readonly pending: Stack | undefined} & Held)
  | ({readonly type: 'writing'; readonly trusted: boolean; readonly pending: Stack | undefined} & Sent)
  | {readonly type: 'stale'}
  | ({readonly type: 'closing'; readonly pending: Stack} & Sent)
  | {readonly type: 'closed'}

export type HistoryPersistEvent =
  | {readonly type: 'trusted'}
  | {readonly type: 'checking'}
  | {readonly type: 'untrusted'}
  | {readonly type: 'read-done'; readonly stack: Stack | undefined}
  | {readonly type: 'read-failed'; readonly error: EvlogError}
  | {readonly type: 'changed'; readonly stack: Stack; readonly user: boolean}
  | {readonly type: 'write-done'; readonly outcome: WidgetHistoryAppendOutcome}
  | {readonly type: 'write-failed'; readonly error: EvlogError}
  | {readonly type: 'left'}
  | {readonly type: 'disposed'}

export type HistoryPersistEffect =
  | {readonly type: 'read'}
  | {readonly type: 'restore'; readonly stack: Stack}
  | {readonly type: 'write'; readonly stack: Stack; readonly base: Stack | undefined}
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
  return {
    state: {type: 'waiting-trust', trusted: false, latest: undefined, user: false, settled: false, readAgain: false},
    effects: [],
  }
}

function read(from: Unread): HistoryPersistTransition {
  return {state: {type: 'reading', ...from}, effects: [{type: 'read'}]}
}

const rebuild: Held = {base: undefined, appends: 0, readAgain: false}

function sentFrom(held: Held): Stack | undefined {
  return held.appends >= REBUILD_AFTER_APPENDS ? undefined : held.base
}

function acknowledged(sent: Sent): Held {
  return {base: sent.sending, appends: sent.base === undefined ? 0 : sent.appends + 1, readAgain: false}
}

function send(trusted: boolean, stack: Stack | undefined, held: Held): HistoryPersistTransition {
  if (stack === undefined || !trusted)
    return {
      state: {type: 'idle', trusted, pending: stack, base: held.base, appends: held.appends, readAgain: held.readAgain},
      effects: [],
    }
  const base = sentFrom(held)
  return {
    state: {
      type: 'writing',
      trusted,
      sending: stack,
      pending: undefined,
      base,
      appends: held.appends,
      readAgain: held.readAgain,
    },
    effects: [{type: 'write', stack, base}],
  }
}

function unread(state: UnreadState): Unread {
  return {
    trusted: state.trusted,
    latest: state.latest,
    user: state.user,
    settled: state.settled,
    readAgain: state.readAgain,
  }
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
    const sent = send(state.trusted, state.latest, {...rebuild, readAgain: state.readAgain})
    return {state: sent.state, effects: [...sent.effects, ...settling(state)]}
  }
  return {
    state: {type: 'idle', trusted: state.trusted, pending: undefined, base: event.stack, appends: 0, readAgain: false},
    effects: [{type: 'restore', stack: event.stack}, ...settling(state)],
  }
}

function afterIdle(state: IdleState, event: HistoryPersistEvent): HistoryPersistTransition {
  if (event.type === 'changed') return send(state.trusted, event.stack, state)
  if (event.type === 'trusted') return send(true, state.pending, state)
  if (distrusted(event)) return {state: {...state, trusted: false}, effects: []}
  if (event.type === 'left') return send(state.trusted, state.pending, state)
  return {state, effects: []}
}

function afterWritten(state: WritingState, outcome: WidgetHistoryAppendOutcome): HistoryPersistTransition {
  if (outcome === 'written') return send(state.trusted, state.pending, acknowledged(state))
  if (outcome === 'taken' || (outcome === 'gone' && state.readAgain)) return {state: {type: 'stale'}, effects: []}
  if (outcome === 'full') return send(state.trusted, state.pending ?? state.sending, rebuild)
  const gone: Unread = {
    trusted: state.trusted,
    latest: state.pending ?? state.sending,
    user: false,
    settled: true,
    readAgain: true,
  }
  return gone.trusted ? read(gone) : {state: {type: 'waiting-trust', ...gone}, effects: []}
}

function afterWriting(state: WritingState, event: HistoryPersistEvent): HistoryPersistTransition {
  if (event.type === 'changed') return {state: {...state, pending: event.stack}, effects: []}
  if (event.type === 'trusted' || distrusted(event))
    return {state: {...state, trusted: event.type === 'trusted'}, effects: []}
  if (event.type === 'write-done') return afterWritten(state, event.outcome)
  if (event.type === 'write-failed')
    return {
      state: {type: 'idle', trusted: state.trusted, pending: state.pending ?? state.sending, ...rebuild},
      effects: [{type: 'log', error: event.error}],
    }
  return {state, effects: []}
}

function close(pending: Stack | undefined, base: Stack | undefined): HistoryPersistTransition {
  return {state: {type: 'closed'}, effects: pending === undefined ? [] : [{type: 'write', stack: pending, base}]}
}

function dispose(state: HistoryPersistState): HistoryPersistTransition {
  if (state.type === 'writing' && state.pending !== undefined)
    return {
      state: {
        type: 'closing',
        pending: state.pending,
        sending: state.sending,
        base: state.base,
        appends: state.appends,
        readAgain: state.readAgain,
      },
      effects: [],
    }
  if (state.type === 'idle') return close(state.pending, sentFrom(state))
  return close(undefined, undefined)
}

function afterClosing(state: ClosingState, event: HistoryPersistEvent): HistoryPersistTransition {
  if (event.type === 'write-failed') return close(state.pending, undefined)
  if (event.type !== 'write-done') return {state, effects: []}
  if (event.outcome === 'written') return close(state.pending, sentFrom(acknowledged(state)))
  if (event.outcome === 'full') return close(state.pending, undefined)
  return close(undefined, undefined)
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
