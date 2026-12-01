import type {AgentInstance, Bound, Entry} from './registry-machine.js'

type Item = {value: string; label: string}

type AgentComponent = {
  ref: string
  component: string
  label?: string
  row?: string
  [state: string]: unknown
  items?: Item[]
  more?: number
  text?: string[]
  buttons?: string[]
  pending?: boolean
  error?: string
  section?: string
  confirm?: string
  offPage?: boolean
  actions: string[]
}

type AgentAction = {
  ref: string
  component: string
  label?: string
  action: string
  args: unknown[]
  confirm?: string
}

type Allow = (step: AgentAction, context: {signal: AbortSignal}) => boolean | Promise<boolean>

type Found = {entry: Entry; instance: AgentInstance; parts: Bound[]}

type Place = {ref: string; item: {value: unknown; label: string}; swaps: boolean; paged: boolean}

type Stepped = {entry: Entry; secret: boolean}

type Caller = {allow: Allow | undefined; signal: AbortSignal | undefined; callId: string | undefined}

type AgentState = {
  readonly status: 'idle' | 'calling'
  readonly queue: Promise<unknown>
  readonly caller: Caller | undefined
  readonly refusedBy: Allow | undefined
  readonly scanned: readonly Found[] | undefined
  readonly shownInCall: ReadonlySet<string>
  readonly held: ReadonlyMap<string, readonly string[]>
  readonly routes: ReadonlyMap<string, readonly Place[]>
  readonly paged: ReadonlySet<string>
  readonly looked: ReadonlyMap<AgentInstance, readonly Item[]>
  readonly surveyed: boolean
  readonly partial: boolean
  readonly stepped: Stepped | undefined
  readonly noted: readonly AgentComponent[] | undefined
  readonly rowAt: ReadonlyMap<AgentComponent, Element>
}

type AgentEvent =
  | {readonly type: 'queued'; readonly queue: Promise<unknown>}
  | {readonly type: 'callStarted'; readonly caller: Caller}
  | {readonly type: 'callEnded'}
  | {readonly type: 'refused'; readonly by: Allow}
  | {readonly type: 'scanned'; readonly found: readonly Found[]}
  | {readonly type: 'scanCleared'}
  | {readonly type: 'shown'; readonly ref: string}
  | {readonly type: 'actStarted'}
  | {readonly type: 'stepStarted'}
  | {readonly type: 'looksCleared'}
  | {
      readonly type: 'placeHeld'
      readonly path: string
      readonly labels: readonly string[]
      readonly paged: boolean
      readonly route: readonly Place[]
    }
  | {readonly type: 'listLooked'; readonly instance: AgentInstance; readonly items: readonly Item[]}
  | {readonly type: 'surveyed'}
  | {readonly type: 'missed'}
  | {readonly type: 'stepped'; readonly step: Stepped}
  | {readonly type: 'notingStarted'}
  | {
      readonly type: 'noted'
      readonly components: readonly AgentComponent[]
      readonly rows: ReadonlyMap<AgentComponent, Element>
    }
  | {readonly type: 'notingEnded'}

type AgentEffect = {readonly type: 'clearScanSoon'}

type AgentTransition = {readonly state: AgentState; readonly effects: readonly AgentEffect[]}

function createAgentState(): AgentState {
  return {
    status: 'idle',
    queue: Promise.resolve(),
    caller: undefined,
    refusedBy: undefined,
    scanned: undefined,
    shownInCall: new Set(),
    held: new Map(),
    routes: new Map(),
    paged: new Set(),
    looked: new Map(),
    surveyed: false,
    partial: false,
    stepped: undefined,
    noted: undefined,
    rowAt: new Map(),
  }
}

function step(state: AgentState, effects: readonly AgentEffect[] = []): AgentTransition {
  return {state, effects}
}

function placeHeld(state: AgentState, event: Extract<AgentEvent, {type: 'placeHeld'}>) {
  return step({
    ...state,
    held: new Map(state.held).set(event.path, event.labels),
    paged: event.paged ? new Set(state.paged).add(event.path) : state.paged,
    routes: new Map(state.routes).set(event.path, event.route),
  })
}

function noted(state: AgentState, event: Extract<AgentEvent, {type: 'noted'}>) {
  if (!state.noted) {
    return step(state)
  }
  return step({
    ...state,
    noted: [...state.noted, ...event.components],
    rowAt: new Map([...state.rowAt, ...event.rows]),
  })
}

function transitionCall(state: AgentState, event: AgentEvent): AgentTransition | undefined {
  if (event.type === 'queued') return step({...state, queue: event.queue})
  if (event.type === 'callStarted') return step({...state, status: 'calling', caller: event.caller})
  if (event.type === 'callEnded') return step({...state, status: 'idle', caller: undefined})
  if (event.type === 'refused') return step({...state, refusedBy: event.by})
  if (event.type === 'scanned') return step({...state, scanned: event.found}, [{type: 'clearScanSoon'}])
  if (event.type === 'scanCleared') return step({...state, scanned: undefined})
  if (event.type === 'shown') return step({...state, shownInCall: new Set(state.shownInCall).add(event.ref)})
  if (event.type === 'actStarted') return step({...state, scanned: undefined, shownInCall: new Set()})
  return undefined
}

function transitionLook(state: AgentState, event: AgentEvent): AgentTransition {
  if (event.type === 'stepStarted') {
    return step({
      ...state,
      held: new Map(),
      routes: new Map(),
      paged: new Set(),
      looked: new Map(),
      surveyed: false,
      partial: false,
      stepped: undefined,
    })
  }
  if (event.type === 'looksCleared') return step({...state, held: new Map(), routes: new Map(), paged: new Set()})
  if (event.type === 'placeHeld') return placeHeld(state, event)
  if (event.type === 'listLooked') {
    return step({...state, looked: new Map(state.looked).set(event.instance, event.items)})
  }
  if (event.type === 'surveyed') return step({...state, surveyed: true})
  if (event.type === 'missed') return step({...state, partial: true})
  if (event.type === 'stepped') return step({...state, stepped: event.step})
  if (event.type === 'notingStarted') return step({...state, noted: [], rowAt: new Map()})
  if (event.type === 'noted') return noted(state, event)
  if (event.type === 'notingEnded') return step({...state, noted: undefined})
  return step(state)
}

function transitionAgent(state: AgentState, event: AgentEvent): AgentTransition {
  return transitionCall(state, event) ?? transitionLook(state, event)
}

export {
  createAgentState,
  transitionAgent,
  type AgentAction,
  type AgentComponent,
  type AgentEffect,
  type AgentEvent,
  type AgentState,
  type Allow,
  type Found,
  type Item,
  type Place,
}
