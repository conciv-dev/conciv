import {Effect, type Scope} from 'effect'
import type {BaseContext} from '@conciv/frontend-plugin-api'
import type {MetricWithAttribution} from 'web-vitals/attribution'
import {
  initialTelemetryState,
  transitionTelemetry,
  type Observed,
  type RunningCall,
  type TelemetryEvent,
} from './telemetry-machine.js'

export type Telemetry = {
  readonly started: (call: RunningCall) => void
  readonly settled: (requestId: string) => void
}

function readRequest(entry: PerformanceResourceTiming): Observed {
  const path = URL.parse(entry.name)?.pathname ?? entry.name
  return {
    kind: 'request',
    name: path,
    url: entry.name,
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

export function makeTelemetry(log: BaseContext['log']): Effect.Effect<Telemetry, never, Scope.Scope> {
  return Effect.gen(function* () {
    const machine = {state: initialTelemetryState}
    const stopped = new AbortController()
    yield* Effect.addFinalizer(() => Effect.sync(() => stopped.abort()))

    const dispatch = (event: TelemetryEvent): void => {
      if (stopped.signal.aborted) return
      const next = transitionTelemetry(machine.state, event)
      machine.state = next.state
      next.effects.forEach((effect) => log.info({...effect.event}))
    }

    const record = (observed: Observed, at: number): void => dispatch({type: 'observed', observed, at})

    yield* Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new PerformanceObserver((list) =>
          list
            .getEntries()
            .filter((entry): entry is PerformanceResourceTiming => entry instanceof PerformanceResourceTiming)
            .forEach((entry) => record(readRequest(entry), entry.startTime)),
        )
        observer.observe({type: 'resource', buffered: true})
        return observer
      }),
      (observer) => Effect.sync(() => observer.disconnect()),
    )

    yield* Effect.tryPromise({try: () => import('web-vitals/attribution'), catch: (error) => error}).pipe(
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
      Effect.forkScoped,
    )

    return {
      started: (call) => dispatch({type: 'call.started', call, at: performance.now()}),
      settled: (requestId) => dispatch({type: 'call.settled', requestId, at: performance.now()}),
    }
  })
}
