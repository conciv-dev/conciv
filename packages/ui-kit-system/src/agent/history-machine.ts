import type {ObservedChange} from './registry.js'

type HistoryEntry = {
  id: string
  ref: string
  label: string
  key: string
  value: unknown
  previous: unknown
  source: string
  reason: string
  reverted?: boolean
  redacted?: boolean
  callId?: string
}

type HistoryState = {
  readonly status: 'recording'
  readonly entries: readonly HistoryEntry[]
  readonly position: number
  readonly count: number
  readonly restoring: ReadonlySet<string>
}

type HistoryEvent =
  | {
      readonly type: 'heard'
      readonly observed: ObservedChange
      readonly keys: readonly string[]
      readonly coalesce: boolean
      readonly redacted: boolean
    }
  | {readonly type: 'moved'; readonly position: number}
  | {readonly type: 'reverted'; readonly undone: ReadonlySet<HistoryEntry>; readonly stayed: ReadonlySet<string>}
  | {readonly type: 'cleared'; readonly dropped: ReadonlySet<string>}
  | {readonly type: 'restoreStarted'; readonly ids: readonly string[]}
  | {readonly type: 'restoreLeft'; readonly id: string}
  | {readonly type: 'restoreEnded'}

type HistoryEffect = {readonly type: 'emit'}

type HistoryTransition = {readonly state: HistoryState; readonly effects: readonly HistoryEffect[]}

const idOf = (change: {ref: string; key: string}) => `${change.ref}:${change.key}`

function createHistoryState(): HistoryState {
  return {status: 'recording', entries: [], position: 0, count: 0, restoring: new Set()}
}

const emit: readonly HistoryEffect[] = [{type: 'emit'}]

function withoutRestoring(state: HistoryState, id: string) {
  if (!state.restoring.has(id)) {
    return state
  }
  const restoring = new Set(state.restoring)
  restoring.delete(id)
  return {...state, restoring}
}

function heard(state: HistoryState, event: Extract<HistoryEvent, {type: 'heard'}>): HistoryTransition {
  const {observed} = event
  if (!event.keys.includes(observed.key)) {
    return {state, effects: []}
  }
  const id = idOf(observed)
  if (observed.source === 'agent' && state.restoring.has(id)) {
    return {state, effects: []}
  }
  const left = withoutRestoring(state, id)
  const count = left.count + 1
  const entry: HistoryEntry = {
    id: `e${count}`,
    ref: observed.ref,
    label: observed.label ?? observed.component,
    key: observed.key,
    value: observed.value,
    previous: observed.previous,
    source: observed.source,
    reason: observed.reason,
  }
  if (event.redacted) {
    entry.redacted = true
  }
  if (observed.callId !== undefined) {
    entry.callId = observed.callId
  }
  const kept = left.entries.slice(0, left.position)
  const last = kept.at(-1)
  if (
    event.coalesce &&
    last &&
    !last.reverted &&
    last.ref === entry.ref &&
    last.key === entry.key &&
    last.source === entry.source &&
    last.reason === entry.reason &&
    last.callId === entry.callId &&
    entry.reason !== 'item-press' &&
    entry.reason !== 'imperative'
  ) {
    return {
      state: {...left, count, entries: [...kept.slice(0, -1), {...last, value: entry.value}], position: kept.length},
      effects: emit,
    }
  }
  return {state: {...left, count, entries: [...kept, entry], position: kept.length + 1}, effects: emit}
}

function transitionHistory(state: HistoryState, event: HistoryEvent): HistoryTransition {
  if (event.type === 'heard') return heard(state, event)
  if (event.type === 'moved') return {state: {...state, position: event.position}, effects: emit}
  if (event.type === 'reverted') {
    return {
      state: {
        ...state,
        entries: state.entries.map((entry) =>
          event.undone.has(entry) && !event.stayed.has(idOf(entry)) ? {...entry, reverted: true} : entry,
        ),
      },
      effects: emit,
    }
  }
  if (event.type === 'cleared') {
    const kept = (entry: HistoryEntry) => !event.dropped.has(entry.id)
    return {
      state: {
        ...state,
        entries: state.entries.filter(kept),
        position: state.entries.slice(0, state.position).filter(kept).length,
      },
      effects: emit,
    }
  }
  if (event.type === 'restoreStarted') return {state: {...state, restoring: new Set(event.ids)}, effects: []}
  if (event.type === 'restoreLeft') return {state: withoutRestoring(state, event.id), effects: []}
  return {state: {...state, restoring: new Set()}, effects: []}
}

function selectValueAt(state: HistoryState, position: number, id: string) {
  let value: unknown
  let seen = false
  for (const [index, entry] of state.entries.entries()) {
    if (idOf(entry) !== id) {
      continue
    }
    if (!seen) {
      value = entry.previous
    }
    seen = true
    if (index >= position) {
      break
    }
    if (!entry.reverted) {
      value = entry.value
    }
  }
  return value
}

export {
  createHistoryState,
  idOf,
  selectValueAt,
  transitionHistory,
  type HistoryEffect,
  type HistoryEntry,
  type HistoryEvent,
  type HistoryState,
}
