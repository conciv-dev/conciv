import * as OtelTracer from '@effect/opentelemetry/OtelTracer'
import {Effect, Layer, Option, Result, Schema} from 'effect'
import type {DrainContext} from 'evlog'
import {observabilityErrors} from '@conciv/errors'
import {evlogLoggerLayer} from '@conciv/errors/effect-log'
import {effectiveLogs, parseRetention, type EffectiveLogs, type Retention} from '@conciv/types/config-types'
import * as LogStore from './observability/log-store.js'
import * as LogSettings from './observability/log-settings.js'
import * as Otlp from './observability/otlp.js'
import {makeRunId} from './observability/shared.js'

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

const OTLP_FLUSH_WAIT = '3 seconds'

export function layer(
  options: Options,
  logs: EffectiveLogs = UNSET,
  retention?: Retention,
  logDrain?: (context: DrainContext) => void,
) {
  const app = {
    client: options.client ?? 'conciv',
    version: options.version ?? 'unknown',
    channel: options.channel ?? 'local',
    instance: options.instance,
  }
  const run = makeRunId()
  const tracing = Layer.unwrap(Otlp.tracingLayer(options, app, run)).pipe(Layer.catchCause(() => Layer.empty))
  const settings = Layer.unwrap(
    Effect.gen(function* () {
      const store = yield* LogStore.Service
      const otlp = Otlp.otlpDrain(options, app, run)
      yield* Effect.addFinalizer(() =>
        Effect.promise(async () => otlp?.flush()).pipe(Effect.timeout(OTLP_FLUSH_WAIT), Effect.ignore),
      )
      const drain = (context: DrainContext): void => {
        store.drain(context)
        otlp?.(context)
        logDrain?.(context)
      }
      return LogSettings.layer(logs, {drain, service: 'conciv', environment: app.channel})
    }),
  )
  const effectLogs = Layer.unwrap(
    LogSettings.Service.use((current) =>
      Effect.succeed(evlogLoggerLayer({service: 'conciv-engine', source: 'engine'}, current.log)),
    ),
  )
  return effectLogs.pipe(
    Layer.provideMerge(settings),
    Layer.provideMerge(LogStore.layer(retention ?? defaultRetention())),
    Layer.provideMerge(tracing),
  )
}

export const tracer = Effect.serviceOption(OtelTracer.OtelTracer).pipe(Effect.map(Option.getOrUndefined))
