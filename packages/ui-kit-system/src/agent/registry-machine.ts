import {sameValue} from './support.js'
import type {ArgsSchema} from './args.js'
import type {ChangeSource} from './modality.js'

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
  callId?: string
}

type Part = {slot: string; key?: string; el: HTMLElement}
type Bound = Part

type DeclaredActions = Readonly<Record<string, ArgsSchema | null | undefined>>

type AgentDefinition<Api = unknown, State = unknown> = {
  actions?: readonly string[] | DeclaredActions
  closed?: boolean
  items?(api: Api): unknown
  reveals?: boolean
  shown?(state: State): boolean
  secret?: boolean
  controlled?: readonly string[]
  commits?: readonly string[]
  owner?: string
}

type AgentInstance<Api extends object = object> = {
  id: string
  name: string
  get(): Record<string, unknown>
  api: (input: {callId?: string}) => Api
  parts(): Bound[]
  within<Result>(input: {callId: string | undefined; run: () => Result}): Result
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

type Details = {reason: string; source: ChangeSource; callId?: string}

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
  readonly token: symbol
}

type Listener = (change: ObservedChange, parts: Bound[]) => void

type Uncommitted = ReadonlyMap<string, {details: Details; from: unknown}>

type RegistryState = {
  readonly status: 'listening'
  count: number
  readonly entries: Map<string, Entry>
  readonly byId: Map<string, string>
  readonly byToken: Map<symbol, string>
  readonly retired: Map<string, {at: number; refs: readonly string[]}>
  readonly offPage: Map<string, OffPageComponent>
  readonly placeOf: Map<string, readonly string[]>
  readonly leftFrom: Map<string, number>
  readonly canceled: Map<string, string>
  readonly failed: Map<string, unknown>
  readonly uncommitted: Map<symbol, Uncommitted>
  readonly listeners: Map<Listener, boolean>
}

type RegistryEvent =
  | {
      readonly type: 'added'
      readonly instance: AgentInstance
      readonly definition: AgentDefinition
      readonly token: symbol
    }
  | {readonly type: 'retired'; readonly token: symbol}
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
  | {readonly type: 'startedCleared'; readonly token: symbol; readonly key: string}
  | {readonly type: 'canceled'; readonly id: string; readonly key: string; readonly source: ChangeSource}
  | {readonly type: 'canceledCleared'}
  | {readonly type: 'failed'; readonly id: string; readonly error: unknown}
  | {
      readonly type: 'stepCommitted'
      readonly entry: Entry | undefined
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
  | {readonly type: 'clearStarted'; readonly token: symbol; readonly key: string}
  | {
      readonly type: 'commit'
      readonly id: string
      readonly key: string
      readonly value: unknown
      readonly details: Details
    }

type RegistryStep = {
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
    byToken: new Map(),
    retired: new Map(),
    offPage: new Map(),
    placeOf: new Map(),
    leftFrom: new Map(),
    canceled: new Map(),
    failed: new Map(),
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

function moveToEnd<Key, Value>(map: Map<Key, Value>, key: Key, value: Value, limit: number) {
  map.delete(key)
  map.set(key, value)
  const oldest = map.keys().next()
  if (map.size > limit && !oldest.done) {
    map.delete(oldest.value)
  }
}

const sameList = (a: readonly string[] | undefined, b: readonly string[]) =>
  !!a && a.length === b.length && a.every((item, index) => item === b[index])

const sameSeen = (a: Record<string, unknown> | undefined, b: Record<string, unknown>) =>
  !!a && Object.keys(a).length === Object.keys(b).length && Object.keys(b).every((key) => Object.is(a[key], b[key]))

function setOrDelete<Value>(map: Map<string, Value>, key: string, value: Value | undefined) {
  if (value === undefined) {
    map.delete(key)
    return
  }
  map.set(key, value)
}

function keptOnPage<Value>(map: Map<string, Value>, offPage: ReadonlyMap<string, OffPageComponent>) {
  for (const ref of map.keys()) {
    if (!offPage.has(ref)) {
      map.delete(ref)
    }
  }
}

function pruneOffPage(state: RegistryState) {
  keptOnPage(state.placeOf, state.offPage)
  keptOnPage(state.leftFrom, state.offPage)
}

function step(state: RegistryState, effects: readonly RegistryEffect[] = []): RegistryStep {
  return {state, effects}
}

function updateEntry(state: RegistryState, ref: string, update: (entry: Entry) => Entry) {
  const entry = state.entries.get(ref)
  if (entry) {
    state.entries.set(ref, update(entry))
  }
}

function added(state: RegistryState, instance: AgentInstance, definition: AgentDefinition, token: symbol) {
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
    token,
    secret: definition.secret,
  }
  state.entries.set(entry.ref, entry)
  state.byId.set(entry.id, entry.ref)
  state.byToken.set(token, entry.ref)
  state.count = count
  return step(state)
}

function selectEntryByToken(state: RegistryState, token: symbol) {
  const ref = state.byToken.get(token)
  return ref === undefined ? undefined : state.entries.get(ref)
}

function retired(state: RegistryState, token: symbol) {
  const entry = selectEntryByToken(state, token)
  if (!entry) {
    return step(state)
  }
  const {ref, id} = entry
  state.entries.delete(ref)
  if (state.byId.get(id) === ref) {
    state.byId.delete(id)
  }
  state.byToken.delete(entry.token)
  if (!entry.key || !entry.shown || entry.secret || entry.offLimits) {
    return step(state)
  }
  const queued = state.retired.get(entry.key)
  if (queued?.at === state.count) {
    state.retired.set(entry.key, {at: queued.at, refs: [...queued.refs, entry.ref]})
  } else {
    moveToEnd(state.retired, entry.key, {at: state.count, refs: [entry.ref]}, retiredLimit)
  }
  return step(state, [{type: 'keepOffPage', entry}])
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
  setOrDelete(state.placeOf, entry.ref, entry.sections)
  setOrDelete(state.leftFrom, entry.ref, entry.listed)
  moveToEnd(state.offPage, entry.ref, last, offPageLimit)
  pruneOffPage(state)
  return step(state)
}

function sameRemembered(entry: Entry, event: Extract<RegistryEvent, {type: 'remembered'}>) {
  return (
    entry.label === event.label &&
    entry.row === event.row &&
    entry.secret === event.secret &&
    entry.offLimits === event.offLimits &&
    sameList(entry.sections, event.sections)
  )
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
  const unchanged = sameRemembered(entry, event)
  if (first && event.hidden && event.label === undefined) {
    if (!unchanged) {
      state.entries.set(entry.ref, fields)
    }
    return step(state)
  }
  const named = {...fields, key: `${entry.component}|${event.label}|${event.row}|${event.sections.join('>')}`}
  if (!first && unchanged && named.key === entry.key) {
    return step(state)
  }
  const queue = first ? state.retired.get(named.key)?.refs : undefined
  const ref = queue?.[0]
  if (!queue || !ref) {
    state.entries.set(entry.ref, named)
    return step(state)
  }
  const rest = queue.slice(1)
  const reclaimed = state.retired.get(named.key)
  setOrDelete(state.retired, named.key, rest.length && reclaimed ? {at: reclaimed.at, refs: rest} : undefined)
  state.offPage.delete(ref)
  state.entries.delete(entry.ref)
  state.entries.set(ref, {...named, ref})
  if (state.byId.get(entry.id) === entry.ref) {
    state.byId.set(entry.id, ref)
  }
  state.byToken.set(entry.token, ref)
  pruneOffPage(state)
  return step(state)
}

function changed(state: RegistryState, event: Extract<RegistryEvent, {type: 'changed'}>) {
  const entry = selectRegistryEntry(state, event.id)
  if (!entry) {
    return step(state)
  }
  const {key, value, previous, details} = event
  const {source} = details
  if (source === 'agent' && entry.commits?.includes(key)) {
    state.uncommitted.set(entry.token, uncommittedStep(state.uncommitted.get(entry.token), key, details, previous))
  }
  if (!state.listeners.size) {
    return step(state)
  }
  const held = !!entry.commits?.includes(key) && source !== 'programmatic' && source !== 'agent'
  if (entry.started.has(key) !== held) {
    updateEntry(state, entry.ref, (current) => ({
      ...current,
      started: setIn(current.started, key, held ? previous : value),
    }))
  }
  return step(state, [{type: 'notify', ref: entry.ref, key, value, previous, details, live: held || undefined}])
}

function uncommittedStep(changes: Uncommitted | undefined, key: string, details: Details, previous: unknown) {
  const before = changes?.get(key)
  return setIn(changes ?? new Map(), key, {details, from: before ? before.from : previous})
}

function committed(state: RegistryState, event: Extract<RegistryEvent, {type: 'committed'}>) {
  const entry = selectRegistryEntry(state, event.id)
  const changes = entry && state.uncommitted.get(entry.token)
  if (entry && changes) {
    state.uncommitted.set(entry.token, deleteIn(changes, event.key))
  }
  if (!state.listeners.size || !entry?.started.has(event.key)) {
    return step(state)
  }
  return step(state, [
    {
      type: 'notify',
      ref: entry.ref,
      key: event.key,
      value: event.value,
      previous: entry.started.get(event.key),
      details: event.details,
      live: false,
    },
    {type: 'clearStarted', token: entry.token, key: event.key},
  ])
}

function startedCleared(state: RegistryState, token: symbol, key: string) {
  const entry = selectEntryByToken(state, token)
  if (!entry?.started.has(key)) {
    return step(state)
  }
  updateEntry(state, entry.ref, (current) => ({...current, started: deleteIn(current.started, key)}))
  return step(state)
}

function stepCommitted(state: RegistryState, entry: Entry | undefined, current: Record<string, unknown> | undefined) {
  const changes = entry && state.uncommitted.get(entry.token)
  state.uncommitted.clear()
  if (!changes || !current || !entry) {
    return step(state)
  }
  const effects: RegistryEffect[] = []
  for (const [key, {details, from}] of changes) {
    if (sameValue(current[key], from)) {
      continue
    }
    effects.push({type: 'commit', id: entry.id, key, value: current[key], details: {...details, source: 'agent'}})
  }
  return step(state, effects)
}

function canceling(
  state: RegistryState,
  event: Extract<RegistryEvent, {type: 'canceled' | 'canceledCleared' | 'failed'}>,
) {
  if (event.type === 'canceledCleared') {
    state.canceled.clear()
    state.failed.clear()
    return step(state)
  }
  if (event.type === 'failed') {
    state.failed.set(event.id, event.error)
    return step(state)
  }
  if (event.source === 'agent') {
    state.canceled.set(event.id, event.key)
  }
  return step(state)
}

function guarded(state: RegistryState, event: Extract<RegistryEvent, {type: 'guarded'}>) {
  const entry = state.entries.get(event.ref)
  if (entry?.secret === event.secret && entry.offLimits === event.offLimits) {
    return step(state)
  }
  updateEntry(state, event.ref, (each) => ({...each, secret: event.secret, offLimits: event.offLimits}))
  return step(state)
}

function sawEntry(state: RegistryState, event: Extract<RegistryEvent, {type: 'seen'}>) {
  const entry = state.entries.get(event.ref)
  const same =
    !entry ||
    ((event.shown === undefined || event.shown === entry.shown) &&
      (event.listed === undefined || event.listed === entry.listed) &&
      (event.seen === undefined || sameSeen(entry.seen, event.seen)))
  if (same) {
    return step(state)
  }
  updateEntry(state, event.ref, (each) => ({
    ...each,
    shown: event.shown ?? each.shown,
    seen: event.seen ?? each.seen,
    listed: event.listed ?? each.listed,
  }))
  return step(state)
}

function forgotten(state: RegistryState, ref: string) {
  state.offPage.delete(ref)
  pruneOffPage(state)
  return step(state)
}

function advanceRegistry(state: RegistryState, event: RegistryEvent): RegistryStep {
  if (event.type === 'added') return added(state, event.instance, event.definition, event.token)
  if (event.type === 'retired') return retired(state, event.token)
  if (event.type === 'keptOffPage') return keptOffPage(state, event.entry, event.seen)
  if (event.type === 'remembered') return remembered(state, event)
  if (event.type === 'guarded') return guarded(state, event)
  if (event.type === 'seen') return sawEntry(state, event)
  if (event.type === 'forgotten') return forgotten(state, event.ref)
  if (event.type === 'changed') return changed(state, event)
  if (event.type === 'committed') return committed(state, event)
  if (event.type === 'startedCleared') return startedCleared(state, event.token, event.key)
  if (event.type === 'canceled' || event.type === 'canceledCleared' || event.type === 'failed')
    return canceling(state, event)
  if (event.type === 'stepCommitted') return stepCommitted(state, event.entry, event.state)
  if (event.type === 'listened') {
    state.listeners.set(event.listener, event.live)
    return step(state)
  }
  state.listeners.delete(event.listener)
  return step(state)
}

function selectRegistryEntry(state: RegistryState, id: string) {
  const ref = state.byId.get(id)
  return ref === undefined ? undefined : state.entries.get(ref)
}

export {
  createRegistryState,
  retiredLimit,
  selectEntryByToken,
  selectRegistryEntry,
  advanceRegistry,
  stateKeys,
  type AgentDefinition,
  type AgentInstance,
  type Bound,
  type DeclaredActions,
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
