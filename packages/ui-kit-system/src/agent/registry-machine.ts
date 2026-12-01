import type {ChangeSource} from './modality.js'
import {sameValue} from './support.js'

type ObservedChange = {
  ref: string
  component: string
  id: string
  label?: string
  row?: string
  key: string
  value: unknown
  previous: unknown
  reason: string
  source: ChangeSource
}

type Part = {slot: string; key?: string; el: HTMLElement}
type Bound = Part

type AgentDefinition<Api = unknown, State = unknown> = {
  actions?: readonly string[]
  closed?: boolean
  items?(api: Api): unknown
  reveals?: boolean
  shown?(state: State): boolean
  secret?: boolean
  controlled?: readonly string[]
  commits?: readonly string[]
}

type AgentInstance<Api extends object = object> = {
  id: string
  name: string
  get(): Record<string, unknown>
  api: (input: {callId?: string}) => Api
  parts(): Bound[]
  commit?: (input: {key: string; value: unknown; details: Details}) => void
}

type OffPageComponent = {
  ref: string
  component: string
  label?: string
  row?: string
  offPage: true
  actions: string[]
  [state: string]: unknown
}

type Details = {reason: string; source: ChangeSource}

type Entry = {
  readonly ref: string
  readonly id: string
  readonly key?: string
  readonly label?: string
  readonly row?: string
  readonly sections?: readonly string[]
  readonly listed?: number
  readonly shown?: boolean
  readonly seen?: Record<string, unknown>
  readonly secret?: boolean
  readonly offLimits?: boolean
  readonly component: string
  readonly agent: AgentDefinition | undefined
  readonly controlled: readonly string[] | undefined
  readonly commits: readonly string[] | undefined
  readonly started: ReadonlyMap<string, unknown>
  readonly instance: WeakRef<AgentInstance>
}

type Listener = (change: ObservedChange, parts: Bound[]) => void

type Uncommitted = ReadonlyMap<string, {details: Details; from: unknown}>

type RegistryState = {
  readonly status: 'listening'
  readonly count: number
  readonly entries: ReadonlyMap<string, Entry>
  readonly byId: ReadonlyMap<string, string>
  readonly retired: ReadonlyMap<string, {at: number; refs: readonly string[]}>
  readonly offPage: ReadonlyMap<string, OffPageComponent>
  readonly placeOf: ReadonlyMap<string, readonly string[]>
  readonly leftFrom: ReadonlyMap<string, number>
  readonly canceled: ReadonlyMap<string, string>
  readonly uncommitted: ReadonlyMap<string, Uncommitted>
  readonly listeners: ReadonlyMap<Listener, boolean>
}

type RegistryEvent =
  | {readonly type: 'added'; readonly instance: AgentInstance; readonly definition: AgentDefinition}
  | {readonly type: 'retired'; readonly ref: string; readonly id: string}
  | {readonly type: 'keptOffPage'; readonly entry: Entry; readonly seen: Record<string, unknown> | undefined}
  | {
      readonly type: 'remembered'
      readonly ref: string
      readonly label: string | undefined
      readonly row: string | undefined
      readonly secret: boolean
      readonly offLimits: boolean
      readonly sections: readonly string[]
      readonly hidden: boolean
    }
  | {readonly type: 'guarded'; readonly ref: string; readonly secret: boolean; readonly offLimits: boolean}
  | {
      readonly type: 'seen'
      readonly ref: string
      readonly shown?: boolean
      readonly seen?: Record<string, unknown>
      readonly listed?: number
    }
  | {readonly type: 'forgotten'; readonly ref: string}
  | {
      readonly type: 'changed'
      readonly id: string
      readonly key: string
      readonly value: unknown
      readonly previous: unknown
      readonly details: Details
    }
  | {
      readonly type: 'committed'
      readonly id: string
      readonly key: string
      readonly value: unknown
      readonly details: Details
    }
  | {readonly type: 'canceled'; readonly id: string; readonly key: string; readonly source: ChangeSource}
  | {readonly type: 'canceledCleared'}
  | {
      readonly type: 'stepCommitted'
      readonly id: string | undefined
      readonly state: Record<string, unknown> | undefined
    }
  | {readonly type: 'listened'; readonly listener: Listener; readonly live: boolean}
  | {readonly type: 'unlistened'; readonly listener: Listener}

type RegistryEffect =
  | {
      readonly type: 'notify'
      readonly ref: string
      readonly key: string
      readonly value: unknown
      readonly previous: unknown
      readonly details: Details
      readonly live: boolean | undefined
    }
  | {readonly type: 'keepOffPage'; readonly entry: Entry}
  | {
      readonly type: 'commit'
      readonly id: string
      readonly key: string
      readonly value: unknown
      readonly details: Details
    }

type RegistryTransition = {
  readonly state: RegistryState
  readonly effects: readonly RegistryEffect[]
}

const retiredLimit = 500
const offPageLimit = 50

function createRegistryState(): RegistryState {
  return {
    status: 'listening',
    count: 0,
    entries: new Map(),
    byId: new Map(),
    retired: new Map(),
    offPage: new Map(),
    placeOf: new Map(),
    leftFrom: new Map(),
    canceled: new Map(),
    uncommitted: new Map(),
    listeners: new Map(),
  }
}

const stateKeys = (entry: Pick<Entry, 'controlled'>, state: Record<string, unknown>) =>
  entry.controlled ?? ['open', 'value', 'checked'].filter((key) => key in state)

function setIn<Key, Value>(map: ReadonlyMap<Key, Value>, key: Key, value: Value) {
  return new Map(map).set(key, value)
}

function deleteIn<Key, Value>(map: ReadonlyMap<Key, Value>, key: Key) {
  const next = new Map(map)
  next.delete(key)
  return next
}

function moveToEnd<Key, Value>(map: ReadonlyMap<Key, Value>, key: Key, value: Value, limit: number) {
  const next = deleteIn(map, key).set(key, value)
  const oldest = next.keys().next()
  if (next.size > limit && !oldest.done) {
    next.delete(oldest.value)
  }
  return next
}

function step(state: RegistryState, effects: readonly RegistryEffect[] = []): RegistryTransition {
  return {state, effects}
}

function updateEntry(state: RegistryState, ref: string, update: (entry: Entry) => Entry) {
  const entry = state.entries.get(ref)
  return entry ? {...state, entries: setIn(state.entries, ref, update(entry))} : state
}

function added(state: RegistryState, instance: AgentInstance, definition: AgentDefinition) {
  const count = state.count + 1
  const entry: Entry = {
    ref: `c${count}`,
    id: instance.id,
    component: instance.name,
    agent: definition,
    controlled: definition.controlled,
    commits: definition.commits,
    started: new Map(),
    instance: new WeakRef(instance),
    secret: definition.secret,
  }
  return step({
    ...state,
    count,
    entries: setIn(state.entries, entry.ref, entry),
    byId: setIn(state.byId, entry.id, entry.ref),
  })
}

function retired(state: RegistryState, ref: string, id: string) {
  const entry = state.entries.get(ref)
  if (entry?.id !== id) {
    return step(state)
  }
  const removed = {
    ...state,
    entries: deleteIn(state.entries, ref),
    byId: state.byId.get(id) === ref ? deleteIn(state.byId, id) : state.byId,
  }
  if (!entry.key || !entry.shown || entry.secret || entry.offLimits) {
    return step(removed)
  }
  const queued = state.retired.get(entry.key)
  const retiredRefs =
    queued?.at === state.count
      ? setIn(state.retired, entry.key, {at: queued.at, refs: [...queued.refs, entry.ref]})
      : moveToEnd(state.retired, entry.key, {at: state.count, refs: [entry.ref]}, retiredLimit)
  return step({...removed, retired: retiredRefs}, [{type: 'keepOffPage', entry}])
}

function keptOffPage(state: RegistryState, entry: Entry, seen: Record<string, unknown> | undefined) {
  if (!entry.key || !entry.shown || entry.secret || entry.offLimits || state.offPage.has(entry.ref)) {
    return step(state)
  }
  const keys = stateKeys(entry, seen ?? {}).filter((key) => key !== 'open')
  if (!seen || !keys.length) {
    return step(state)
  }
  const last: OffPageComponent = {
    ref: entry.ref,
    component: entry.component,
    offPage: true,
    actions: [],
  }
  if (entry.label) {
    last.label = entry.label
  }
  if (entry.row) {
    last.row = entry.row
  }
  for (const key of keys) {
    if (key === 'value' || seen[key] !== '') {
      last[key] = seen[key] ?? null
    }
  }
  return step({
    ...state,
    placeOf: entry.sections ? setIn(state.placeOf, entry.ref, entry.sections) : deleteIn(state.placeOf, entry.ref),
    leftFrom:
      entry.listed === undefined ? deleteIn(state.leftFrom, entry.ref) : setIn(state.leftFrom, entry.ref, entry.listed),
    offPage: moveToEnd(state.offPage, entry.ref, last, offPageLimit),
  })
}

function remembered(state: RegistryState, event: Extract<RegistryEvent, {type: 'remembered'}>) {
  const entry = state.entries.get(event.ref)
  if (!entry) {
    return step(state)
  }
  const first = !entry.key
  const fields = {
    ...entry,
    label: event.label,
    row: event.row,
    secret: event.secret,
    offLimits: event.offLimits,
    sections: event.sections,
  }
  if (first && event.hidden && event.label === undefined) {
    return step({...state, entries: setIn(state.entries, entry.ref, fields)})
  }
  const named = {...fields, key: `${entry.component}|${event.label}|${event.row}|${event.sections.join('>')}`}
  const queue = first ? state.retired.get(named.key)?.refs : undefined
  const ref = queue?.[0]
  if (!queue || !ref) {
    return step({...state, entries: setIn(state.entries, entry.ref, named)})
  }
  const rest = queue.slice(1)
  const reclaimed = state.retired.get(named.key)
  return step({
    ...state,
    retired:
      rest.length && reclaimed
        ? setIn(state.retired, named.key, {at: reclaimed.at, refs: rest})
        : deleteIn(state.retired, named.key),
    offPage: deleteIn(state.offPage, ref),
    entries: deleteIn(state.entries, entry.ref).set(ref, {...named, ref}),
    byId: state.byId.get(entry.id) === entry.ref ? setIn(state.byId, entry.id, ref) : state.byId,
  })
}

function changed(state: RegistryState, event: Extract<RegistryEvent, {type: 'changed'}>) {
  const ref = state.byId.get(event.id)
  const entry = ref === undefined ? undefined : state.entries.get(ref)
  if (!entry) {
    return step(state)
  }
  const {key, value, previous, details} = event
  const {source} = details
  const stepped =
    source === 'agent' && entry.commits?.includes(key)
      ? setIn(state.uncommitted, entry.id, uncommittedStep(state.uncommitted.get(entry.id), key, details, previous))
      : state.uncommitted
  const next = {...state, uncommitted: stepped}
  if (!next.listeners.size) {
    return step(next)
  }
  const held = !!entry.commits?.includes(key) && source !== 'programmatic' && source !== 'agent'
  const started = entry.started.has(key) === held ? entry.started : setIn(entry.started, key, held ? previous : value)
  return step(
    updateEntry(next, entry.ref, (current) => ({...current, started})),
    [{type: 'notify', ref: entry.ref, key, value, previous, details, live: held || undefined}],
  )
}

function uncommittedStep(changes: Uncommitted | undefined, key: string, details: Details, previous: unknown) {
  const before = changes?.get(key)
  return setIn(changes ?? new Map(), key, {details, from: before ? before.from : previous})
}

function committed(state: RegistryState, event: Extract<RegistryEvent, {type: 'committed'}>) {
  const ref = state.byId.get(event.id)
  const entry = ref === undefined ? undefined : state.entries.get(ref)
  const changes = entry && state.uncommitted.get(entry.id)
  const next = changes
    ? {...state, uncommitted: setIn(state.uncommitted, event.id, deleteIn(changes, event.key))}
    : state
  if (!next.listeners.size || !entry?.started.has(event.key)) {
    return step(next)
  }
  return step(
    updateEntry(next, entry.ref, (current) => ({...current, started: deleteIn(current.started, event.key)})),
    [
      {
        type: 'notify',
        ref: entry.ref,
        key: event.key,
        value: event.value,
        previous: entry.started.get(event.key),
        details: event.details,
        live: false,
      },
    ],
  )
}

function stepCommitted(state: RegistryState, id: string | undefined, current: Record<string, unknown> | undefined) {
  const changes = id === undefined ? undefined : state.uncommitted.get(id)
  const next = {...state, uncommitted: new Map()}
  if (!changes || !current || id === undefined) {
    return step(next)
  }
  const effects: RegistryEffect[] = []
  for (const [key, {details, from}] of changes) {
    if (sameValue(current[key], from)) {
      continue
    }
    effects.push({type: 'commit', id, key, value: current[key], details: {reason: details.reason, source: 'agent'}})
  }
  return step(next, effects)
}

function transitionRegistry(state: RegistryState, event: RegistryEvent): RegistryTransition {
  if (event.type === 'added') return added(state, event.instance, event.definition)
  if (event.type === 'retired') return retired(state, event.ref, event.id)
  if (event.type === 'keptOffPage') return keptOffPage(state, event.entry, event.seen)
  if (event.type === 'remembered') return remembered(state, event)
  if (event.type === 'guarded') {
    return step(
      updateEntry(state, event.ref, (entry) => ({...entry, secret: event.secret, offLimits: event.offLimits})),
    )
  }
  if (event.type === 'seen') {
    return step(
      updateEntry(state, event.ref, (entry) => ({
        ...entry,
        shown: event.shown ?? entry.shown,
        seen: event.seen ?? entry.seen,
        listed: event.listed ?? entry.listed,
      })),
    )
  }
  if (event.type === 'forgotten') return step({...state, offPage: deleteIn(state.offPage, event.ref)})
  if (event.type === 'changed') return changed(state, event)
  if (event.type === 'committed') return committed(state, event)
  if (event.type === 'canceled') {
    return step(event.source === 'agent' ? {...state, canceled: setIn(state.canceled, event.id, event.key)} : state)
  }
  if (event.type === 'canceledCleared') return step({...state, canceled: new Map()})
  if (event.type === 'stepCommitted') return stepCommitted(state, event.id, event.state)
  if (event.type === 'listened') return step({...state, listeners: setIn(state.listeners, event.listener, event.live)})
  return step({...state, listeners: deleteIn(state.listeners, event.listener)})
}

function selectRegistryEntry(state: RegistryState, id: string) {
  const ref = state.byId.get(id)
  return ref === undefined ? undefined : state.entries.get(ref)
}

export {
  createRegistryState,
  retiredLimit,
  selectRegistryEntry,
  stateKeys,
  transitionRegistry,
  type AgentDefinition,
  type AgentInstance,
  type Bound,
  type Details,
  type Entry,
  type Listener,
  type ObservedChange,
  type OffPageComponent,
  type Part,
  type RegistryEffect,
  type RegistryEvent,
  type RegistryState,
}
