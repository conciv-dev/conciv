import type {ChangeSource} from './modality.js'
import {sameValue} from './support.js'

type HeldDetails = {readonly reason: string; readonly source: ChangeSource; readonly callId?: string}

type Shown = {readonly value: unknown; readonly previous: unknown}

type Changing = {
  readonly value: unknown
  readonly shown: Shown
  readonly details: HeldDetails
  readonly controlled: boolean
  readonly ask: number
}

type HeldState = {
  readonly status: 'holding'
  readonly values: ReadonlyMap<string, unknown>
  readonly changing: ReadonlyMap<string, readonly Changing[]>
  readonly asked: ReadonlyMap<string, number>
  readonly requested: ReadonlyMap<string, {readonly value: unknown; readonly details: HeldDetails}>
}

type HeldEvent =
  | {
      readonly type: 'requested'
      readonly key: string
      readonly value: unknown
      readonly shown: Shown
      readonly zagDetails: object
      readonly details: HeldDetails
      readonly controlled: boolean
    }
  | {readonly type: 'settled'; readonly key: string; readonly canceled: boolean}
  | {readonly type: 'abandoned'; readonly key: string}
  | {readonly type: 'stored'; readonly key: string; readonly value: unknown}
  | {
      readonly type: 'propChanged'
      readonly key: string
      readonly value: unknown
    }

type HeldEffect =
  | {
      readonly type: 'callApp'
      readonly key: string
      readonly zagDetails: object
      readonly details: HeldDetails
    }
  | {
      readonly type: 'report'
      readonly key: string
      readonly value: unknown
      readonly previous: unknown
      readonly details: HeldDetails
    }
  | {readonly type: 'store'; readonly key: string; readonly value: unknown; readonly details: HeldDetails}
  | {readonly type: 'cancel'; readonly key: string; readonly details: HeldDetails}
  | {readonly type: 'synced'; readonly details: HeldDetails}

type HeldTransition = {readonly state: HeldState; readonly effects: readonly HeldEffect[]}

function createHeldState({keys, initial}: {keys: readonly string[]; initial: (key: string) => unknown}): HeldState {
  return {
    status: 'holding',
    values: new Map(keys.map((key) => [key, initial(key)])),
    changing: new Map(),
    asked: new Map(),
    requested: new Map(),
  }
}

function requested(state: HeldState, event: Extract<HeldEvent, {type: 'requested'}>): HeldTransition {
  const {key, value, shown, details, controlled} = event
  const outer = state.changing.get(key) ?? []
  const current = outer.at(-1)
  if (current && sameValue(current.value, value)) {
    return {state, effects: []}
  }
  const ask = (state.asked.get(key) ?? 0) + 1
  const asked = new Map(state.asked).set(key, ask)
  const previous = state.values.get(key)
  if (sameValue(previous, value)) {
    return {state: {...state, asked}, effects: []}
  }
  const changing = new Map(state.changing).set(key, [...outer, {value, shown, details, controlled, ask}])
  return {
    state: {...state, asked, changing},
    effects: [{type: 'callApp', key, zagDetails: event.zagDetails, details}],
  }
}

function popChange(state: HeldState, key: string): HeldState {
  const stack = state.changing.get(key) ?? []
  const changing = new Map(state.changing)
  if (stack.length > 1) {
    changing.set(key, stack.slice(0, -1))
  } else {
    changing.delete(key)
  }
  return {...state, changing}
}

function settled(state: HeldState, key: string, canceled: boolean): HeldTransition {
  const change = state.changing.get(key)?.at(-1)
  if (!change) {
    return {state, effects: []}
  }
  const next = popChange(state, key)
  const {value, shown, details, controlled} = change
  if (canceled) {
    return {state: next, effects: [{type: 'cancel', key, details}]}
  }
  const askedInside = state.asked.get(key) !== change.ask
  const report: HeldEffect = {type: 'report', key, value: shown.value, previous: shown.previous, details}
  if (controlled) {
    return {state: {...next, requested: new Map(state.requested).set(key, {value, details})}, effects: [report]}
  }
  return {state: next, effects: askedInside ? [report] : [{type: 'store', key, value, details}, report]}
}

function propChanged(state: HeldState, {key, value}: Extract<HeldEvent, {type: 'propChanged'}>): HeldTransition {
  const values = new Map(state.values).set(key, value)
  const asked = state.requested.get(key)
  if (!asked || sameValue(state.values.get(key), value)) {
    return {state: {...state, values}, effects: []}
  }
  const waiting = new Map(state.requested)
  waiting.delete(key)
  return {
    state: {...state, values, requested: waiting},
    effects: sameValue(value, asked.value) ? [{type: 'synced', details: asked.details}] : [],
  }
}

function transitionHeld(state: HeldState, event: HeldEvent): HeldTransition {
  if (event.type === 'requested') {
    return requested(state, event)
  }
  if (event.type === 'settled') {
    return settled(state, event.key, event.canceled)
  }
  if (event.type === 'abandoned') {
    return {state: popChange(state, event.key), effects: []}
  }
  if (event.type === 'stored') {
    return {state: {...state, values: new Map(state.values).set(event.key, event.value)}, effects: []}
  }
  return propChanged(state, event)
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
