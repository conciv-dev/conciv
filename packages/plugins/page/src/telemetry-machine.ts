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
  readonly sessionId?: string
  readonly toolCallId?: string
}

type TelemetryState = {readonly calls: readonly CallWindow[]}

export type TelemetryEvent =
  | {readonly type: 'call.started'; readonly call: RunningCall; readonly at: number}
  | {readonly type: 'call.settled'; readonly requestId: string; readonly at: number}
  | {readonly type: 'observed'; readonly observed: Observed; readonly at: number}

type TelemetryEffect = {readonly type: 'write'; readonly event: Stamped}

type TelemetryTransition = {readonly state: TelemetryState; readonly effects: readonly TelemetryEffect[]}

export const initialTelemetryState: TelemetryState = {calls: []}

const SETTLED_KEPT = 32

function within(call: CallWindow, at: number): boolean {
  return call.startedAt <= at && (call.settledAt === null || at <= call.settledAt)
}

function settle(calls: readonly CallWindow[], requestId: string, at: number): readonly CallWindow[] {
  const marked = calls.map((call) => (call.requestId === requestId ? {...call, settledAt: at} : call))
  const kept = new Set(marked.filter((call) => call.settledAt !== null).slice(-SETTLED_KEPT))
  return marked.filter((call) => call.settledAt === null || kept.has(call))
}

function stamp(observed: Observed, running: RunningCall | undefined): Stamped {
  if (running === undefined) return {...observed, plugin: 'page'}
  if (running.toolCallId === undefined) return {...observed, plugin: 'page', sessionId: running.sessionId}
  return {...observed, plugin: 'page', sessionId: running.sessionId, toolCallId: running.toolCallId}
}

export function transitionTelemetry(state: TelemetryState, event: TelemetryEvent): TelemetryTransition {
  if (event.type === 'call.started') {
    const others = state.calls.filter((call) => call.requestId !== event.call.requestId)
    return {state: {calls: [...others, {...event.call, startedAt: event.at, settledAt: null}]}, effects: []}
  }
  if (event.type === 'call.settled')
    return {state: {calls: settle(state.calls, event.requestId, event.at)}, effects: []}
  const running = state.calls.findLast((call) => within(call, event.at))
  return {state, effects: [{type: 'write', event: stamp(event.observed, running)}]}
}
