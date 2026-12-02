export type RunningCall = {
  readonly requestId: string
  readonly sessionId: string
  readonly toolCallId: string | undefined
}

type CallWindow = RunningCall & {readonly startedAt: number; readonly settledAt: number | null}

type VitalName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB'

export type Observed =
  | {
      readonly kind: 'request'
      readonly name: string
      readonly url: string
      readonly path: string
      readonly initiator: string
      readonly status: number | null
      readonly durationMs: number
      readonly transferSize: number
    }
  | {
      readonly kind: 'vital'
      readonly name: VitalName
      readonly value: number
      readonly rating: string
      readonly target: string | null
    }

type Stamped = Observed & {
  readonly plugin: 'page'
  readonly message: string
  readonly sessionId?: string
  readonly toolCallId?: string
}

type Written = {readonly key: string; readonly endedAt: number}

type TelemetryState = {
  readonly calls: readonly CallWindow[]
  readonly recording: boolean
  readonly vitals: boolean
  readonly written: readonly Written[]
  readonly forgottenUntil: number
}

export type TelemetryEvent =
  | {readonly type: 'level'; readonly recording: boolean}
  | {readonly type: 'call.started'; readonly call: RunningCall; readonly at: number}
  | {readonly type: 'call.settled'; readonly requestId: string; readonly at: number}
  | {readonly type: 'observed'; readonly observed: Observed; readonly at: number}

export type TelemetryEffect =
  | {readonly type: 'write'; readonly level: WriteLevel; readonly event: Stamped}
  | {readonly type: 'observe'}
  | {readonly type: 'disconnect'}
  | {readonly type: 'load-vitals'}

type WriteLevel = 'info' | 'debug'

type TelemetryTransition = {readonly state: TelemetryState; readonly effects: readonly TelemetryEffect[]}

export const initialTelemetryState: TelemetryState = {
  calls: [],
  recording: false,
  vitals: false,
  written: [],
  forgottenUntil: Number.NEGATIVE_INFINITY,
}

const SETTLED_KEPT = 32

const WRITTEN_KEPT = 256

const MODULE_INITIATORS: readonly string[] = ['script', 'link', 'css']

function readLevel(observed: Observed): WriteLevel {
  if (observed.kind === 'vital') return 'info'
  if (observed.status !== null && observed.status >= 400) return 'info'
  return MODULE_INITIATORS.includes(observed.initiator) ? 'debug' : 'info'
}

function readMessage(observed: Observed): string {
  return observed.kind === 'request' ? `request ${observed.path}` : `vital ${observed.name}`
}

function within(call: CallWindow, at: number): boolean {
  return call.startedAt <= at && (call.settledAt === null || at <= call.settledAt)
}

function settle(calls: readonly CallWindow[], requestId: string, at: number): readonly CallWindow[] {
  const marked = calls.map((call) => (call.requestId === requestId ? {...call, settledAt: at} : call))
  const kept = new Set(marked.filter((call) => call.settledAt !== null).slice(-SETTLED_KEPT))
  return marked.filter((call) => call.settledAt === null || kept.has(call))
}

function stamp(observed: Observed, running: RunningCall | undefined): Stamped {
  const labelled: Stamped = {...observed, plugin: 'page', message: readMessage(observed)}
  if (running === undefined) return labelled
  if (running.toolCallId === undefined) return {...labelled, sessionId: running.sessionId}
  return {...labelled, sessionId: running.sessionId, toolCallId: running.toolCallId}
}

function remember(state: TelemetryState, entry: Written): TelemetryState {
  const written = [...state.written, entry]
  const forgotten = written.slice(0, -WRITTEN_KEPT).map((item) => item.endedAt)
  return {...state, written: written.slice(-WRITTEN_KEPT), forgottenUntil: Math.max(state.forgottenUntil, ...forgotten)}
}

function follow(state: TelemetryState, recording: boolean): TelemetryTransition {
  if (recording === state.recording) return {state, effects: []}
  if (!recording) return {state: {...state, recording}, effects: [{type: 'disconnect'}]}
  const vitals: readonly TelemetryEffect[] = state.vitals ? [] : [{type: 'load-vitals'}]
  return {state: {...state, recording, vitals: true}, effects: [{type: 'observe'}, ...vitals]}
}

function observe(state: TelemetryState, observed: Observed, at: number): TelemetryTransition {
  if (!state.recording) return {state, effects: []}
  const write: TelemetryEffect = {
    type: 'write',
    level: readLevel(observed),
    event: stamp(
      observed,
      state.calls.findLast((call) => within(call, at)),
    ),
  }
  if (observed.kind === 'vital') return {state, effects: [write]}
  const key = `${observed.url} ${at}`
  const endedAt = at + observed.durationMs
  if (endedAt <= state.forgottenUntil || state.written.some((entry) => entry.key === key)) return {state, effects: []}
  return {state: remember(state, {key, endedAt}), effects: [write]}
}

export function transitionTelemetry(state: TelemetryState, event: TelemetryEvent): TelemetryTransition {
  if (event.type === 'level') return follow(state, event.recording)
  if (event.type === 'call.started') {
    const others = state.calls.filter((call) => call.requestId !== event.call.requestId)
    return {state: {...state, calls: [...others, {...event.call, startedAt: event.at, settledAt: null}]}, effects: []}
  }
  if (event.type === 'call.settled')
    return {state: {...state, calls: settle(state.calls, event.requestId, event.at)}, effects: []}
  return observe(state, event.observed, event.at)
}
