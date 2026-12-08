import * as OtelTracer from '@effect/opentelemetry/OtelTracer'
import {Effect, Layer, Option, Result, Schema} from 'effect'
import type {DrainContext} from 'evlog'
import {observabilityErrors} from '@conciv/errors'
import {engineLogLayer, makeRunId, Otlp, type LogSettings} from '@internal/log/server'
import {effectiveLogs, parseRetention, type EffectiveLogs, type Retention} from '@conciv/types/config-types'
import * as LogStore from './observability/log-store.js'
import {forkRetentionCleanup} from './retention.js'

export const Options = Schema.Struct({
  endpoint: Schema.optional(Schema.String),
  headers: Schema.optional(Schema.String),
  client: Schema.optional(Schema.String),
  version: Schema.optional(Schema.String),
  channel: Schema.optional(Schema.String),
  instance: Schema.optional(Schema.String),
})
export type Options = typeof Options.Type

function defaultRetention(): Retention {
  const parsed = parseRetention('7d')
  if (Result.isFailure(parsed)) throw observabilityErrors.LOG_RETENTION_INVALID({reason: parsed.failure})
  return parsed.success
}

const UNSET = effectiveLogs({env: {}, project: {}, global: {}, config: {}})

export function layer(
  options: Options,
  logs: EffectiveLogs = UNSET,
  retention?: Retention,
  logDrain?: (context: DrainContext) => void,
): Layer.Layer<LogSettings.Interface | LogStore.Interface> {
  const app = {
    client: options.client ?? 'conciv',
    version: options.version ?? 'unknown',
    channel: options.channel ?? 'local',
    instance: options.instance,
  }
  const run = makeRunId()
  const tracing = Layer.unwrap(Otlp.tracingLayer(options, app, run)).pipe(Layer.catchCause(() => Layer.empty))
  const store = LogStore.Service.pipe(Effect.map((current) => current.drain))
  const retained = retention ?? defaultRetention()
  const cleanup = Layer.effectDiscard(
    LogStore.Service.use((current) => forkRetentionCleanup('logs.cleanup', retained, current.cleanup)),
  )
  return cleanup.pipe(
    Layer.provideMerge(engineLogLayer({otlp: options, app, run, logs, store, logDrain})),
    Layer.provideMerge(LogStore.layer(retained)),
    Layer.provideMerge(tracing),
  )
}

export const tracer = Effect.serviceOption(OtelTracer.OtelTracer).pipe(Effect.map(Option.getOrUndefined))
