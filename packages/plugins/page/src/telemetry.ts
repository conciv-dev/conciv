import {Effect, FiberSet, Stream, type Scope} from 'effect'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import type {ConcivClient} from '@conciv/client'
import type {LogLevel} from '@conciv/types/config-types'
import type {MetricWithAttribution} from 'web-vitals/attribution'
import {redactedUrl} from './redacted-url.js'
import {
  initialTelemetryState,
  transitionTelemetry,
  type Observed,
  type RunningCall,
  type TelemetryEffect,
  type TelemetryEvent,
} from './telemetry-machine.js'

export type Telemetry = {
  readonly follow: (client: ConcivClient) => Effect.Effect<void>
  readonly started: (call: RunningCall) => void
  readonly settled: (requestId: string) => void
}

function readRequest(entry: PerformanceResourceTiming): Observed {
  const url = URL.canParse(entry.name) ? redactedUrl(entry.name) : entry.name
  const path = URL.parse(url)?.pathname ?? url
  return {
    kind: 'request',
    name: path,
    url,
    path,
    initiator: entry.initiatorType,
    status: entry.responseStatus > 0 ? entry.responseStatus : null,
    durationMs: entry.duration,
    transferSize: entry.transferSize,
  }
}

function readTarget(metric: MetricWithAttribution): string | null {
  if (metric.name === 'LCP') return metric.attribution.target ?? null
  if (metric.name === 'INP') return metric.attribution.interactionTarget || null
  if (metric.name === 'CLS') return metric.attribution.largestShiftTarget ?? null
  return null
}

function readVital(metric: MetricWithAttribution): Observed {
  return {kind: 'vital', name: metric.name, value: metric.value, rating: metric.rating, target: readTarget(metric)}
}

const RECORDING_LEVELS: readonly LogLevel[] = ['info', 'debug', 'trace']

function caught(cause: unknown): unknown {
  return cause
}

export function makeTelemetry(log: BaseContext['log']): Effect.Effect<Telemetry, never, Scope.Scope> {
  return Effect.gen(function* () {
    const machine = {state: initialTelemetryState}
    const handles: {observer: PerformanceObserver | undefined} = {observer: undefined}
    const stopped = new AbortController()
    const run = yield* FiberSet.runtime(yield* FiberSet.make())()

    const dispatch = (event: TelemetryEvent): void => {
      if (stopped.signal.aborted) return
      const next = transitionTelemetry(machine.state, event)
      machine.state = next.state
      next.effects.forEach(perform)
    }

    const record = (observed: Observed, at: number): void => dispatch({type: 'observed', observed, at})

    const observe = (): void => {
      const observer = new PerformanceObserver((list) =>
        list
          .getEntries()
          .filter((entry): entry is PerformanceResourceTiming => entry instanceof PerformanceResourceTiming)
          .forEach((entry) => record(readRequest(entry), entry.startTime)),
      )
      handles.observer = observer
      observer.observe({type: 'resource', buffered: true})
    }

    const disconnect = (): void => {
      handles.observer?.disconnect()
      handles.observer = undefined
    }

    const loadVitals = Effect.tryPromise({try: () => import('web-vitals/attribution'), catch: caught}).pipe(
      Effect.flatMap((vitals) =>
        Effect.sync(() => {
          const report = (metric: MetricWithAttribution): void => record(readVital(metric), performance.now())
          vitals.onLCP(report)
          vitals.onINP(report)
          vitals.onCLS(report)
          vitals.onFCP(report)
          vitals.onTTFB(report)
        }),
      ),
      Effect.catch((error) =>
        Effect.sync(() => log.warn({action: 'page', message: 'web vitals could not load', error})),
      ),
    )

    const perform = (effect: TelemetryEffect): void => {
      if (effect.type === 'write') return log[effect.level]({...effect.event})
      if (effect.type === 'observe') return observe()
      if (effect.type === 'disconnect') return disconnect()
      run(loadVitals)
    }

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        stopped.abort()
        disconnect()
      }),
    )

    const follow = (client: ConcivClient): Effect.Effect<void> =>
      Stream.unwrap(
        Effect.tryPromise({try: (signal) => client.logs.level(undefined, {signal}), catch: caught}).pipe(
          Effect.map((levels) => Stream.fromAsyncIterable(levels, caught)),
        ),
      ).pipe(
        Stream.runForEach((levels) =>
          Effect.sync(() => dispatch({type: 'level', recording: RECORDING_LEVELS.includes(levels.widget)})),
        ),
        Effect.catch((error) =>
          Effect.sync(
            () =>
              stopped.signal.aborted ||
              log.warn({action: 'page', message: 'following the log level for page telemetry failed', error}),
          ),
        ),
      )

    return {
      follow,
      started: (call) => dispatch({type: 'call.started', call, at: performance.now()}),
      settled: (requestId) => dispatch({type: 'call.settled', requestId, at: performance.now()}),
    }
  })
}
