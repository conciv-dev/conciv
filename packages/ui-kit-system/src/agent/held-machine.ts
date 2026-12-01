import type {ChangeSource} from './modality.js'

type HeldDetails = {readonly reason: string; readonly source: ChangeSource; readonly callId?: string}

type Pending = {
  readonly value: unknown
  readonly previous: unknown
  readonly details: HeldDetails
  readonly controlled: boolean
}

type HeldState = {
  readonly status: 'holding'
  readonly values: ReadonlyMap<string, unknown>
  readonly pending: ReadonlyMap<string, Pending>
}

type HeldEvent =
  | {
      readonly type: 'requested'
      readonly key: string
      readonly value: unknown
      readonly zagDetails: unknown
      readonly reason: string
      readonly source: ChangeSource
      readonly callId?: string
      readonly controlled: boolean
    }
  | {readonly type: 'canceled'; readonly key: string}
  | {readonly type: 'settled'; readonly key: string}
  | {readonly type: 'propChanged'; readonly key: string; readonly value: unknown}

type HeldEffect =
  | {readonly type: 'callApp'; readonly key: string; readonly zagDetails: unknown; readonly details: HeldDetails}
  | {
      readonly type: 'report'
      readonly key: string
      readonly value: unknown
      readonly previous: unknown
      readonly details: HeldDetails
    }
  | {readonly type: 'store'; readonly key: string; readonly value: unknown}

type HeldTransition = {readonly state: HeldState; readonly effects: readonly HeldEffect[]}

function createHeldState({keys, initial}: {keys: readonly string[]; initial: (key: string) => unknown}): HeldState {
  return {status: 'holding', values: new Map(keys.map((key) => [key, initial(key)])), pending: new Map()}
}

function withoutPending(state: HeldState, key: string): HeldState {
  const pending = new Map(state.pending)
  pending.delete(key)
  return {...state, pending}
}

function settled(state: HeldState, key: string): HeldTransition {
  const pending = state.pending.get(key)
  const next = withoutPending(state, key)
  if (!pending) {
    return {state: next, effects: []}
  }
  const report: HeldEffect = {
    type: 'report',
    key,
    value: pending.value,
    previous: pending.previous,
    details: pending.details,
  }
  return {
    state: next,
    effects: pending.controlled ? [report] : [report, {type: 'store', key, value: pending.value}],
  }
}

function transitionHeld(state: HeldState, event: HeldEvent): HeldTransition {
  if (event.type === 'requested') {
    const details: HeldDetails =
      event.callId === undefined
        ? {reason: event.reason, source: event.source}
        : {reason: event.reason, source: event.source, callId: event.callId}
    const pending: Pending = {
      value: event.value,
      previous: state.values.get(event.key),
      details,
      controlled: event.controlled,
    }
    return {
      state: {...state, pending: new Map(state.pending).set(event.key, pending)},
      effects: [{type: 'callApp', key: event.key, zagDetails: event.zagDetails, details}],
    }
  }
  if (event.type === 'canceled') {
    return {state: withoutPending(state, event.key), effects: []}
  }
  if (event.type === 'settled') {
    return settled(state, event.key)
  }
  return {state: {...state, values: new Map(state.values).set(event.key, event.value)}, effects: []}
}

function selectHeldValue(state: HeldState, key: string) {
  return state.values.get(key)
}

export {
  createHeldState,
  selectHeldValue,
  transitionHeld,
  type HeldDetails,
  type HeldEffect,
  type HeldEvent,
  type HeldState,
}
