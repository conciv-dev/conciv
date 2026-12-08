import * as OtelTracer from '@effect/opentelemetry/OtelTracer'
import {Effect, Layer, Option, Result, Schema} from 'effect'
import type {DrainContext} from 'evlog'
import {observabilityErrors, startLogger} from '@conciv/errors'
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

export type LogDrain = (context: DrainContext) => void

function defaultRetention(): Retention {
  const parsed = parseRetention('7d')
  if (Result.isFailure(parsed)) throw observabilityErrors.LOG_RETENTION_INVALID({reason: parsed.failure})
  return parsed.success
}

const UNSET = effectiveLogs({env: {}, project: {}, global: {}, config: {}})

function writeStderr({event}: DrainContext): void {
  process.stderr.write(`${JSON.stringify(event)}\n`)
}

function drains(outputs: readonly (LogDrain | undefined)[]): LogDrain {
  const present = outputs.filter((output) => output !== undefined)
  return (context) => present.forEach((output) => output(context))
}

export function layer(options: Options, logs: EffectiveLogs = UNSET, logDrain?: LogDrain, retention?: Retention) {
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
      yield* Effect.addFinalizer(() => Effect.promise(async () => otlp?.flush()))
      const drain = drains([store.drain, otlp, logDrain ?? writeStderr])
      return LogSettings.layer(logs, (current) =>
        startLogger(current.level, {
          env: {service: 'conciv', environment: app.channel},
          redact: current.redact,
          pretty: false,
          silent: true,
          drain,
        }),
      )
    }),
  )
  return Layer.mergeAll(settings, evlogLoggerLayer({service: 'conciv-engine', source: 'engine'})).pipe(
    Layer.provideMerge(LogStore.layer(retention ?? defaultRetention())),
    Layer.provideMerge(tracing),
  )
}

export const tracer = Effect.serviceOption(OtelTracer.OtelTracer).pipe(Effect.map(Option.getOrUndefined))
