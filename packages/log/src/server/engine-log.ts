import {Effect, Layer} from 'effect'
import type {DrainContext} from 'evlog'
import {loggerLayer} from 'evlog/effect'
import type {EffectiveLogs} from '@conciv/types/config-types'
import {evlogLoggerLayer} from '../effect-log.js'
import * as LogSettings from './log-settings.js'
import * as Otlp from './otlp.js'

const OTLP_FLUSH_WAIT = '3 seconds'

export type EngineLogOutputs<E, R> = {
  readonly otlp: Otlp.Options
  readonly app: Otlp.App
  readonly run: string
  readonly logs: EffectiveLogs
  readonly store: Effect.Effect<LogSettings.LogDrain, E, R>
  readonly logDrain?: ((context: DrainContext) => void) | undefined
}

export function engineLogLayer<E, R>(outputs: EngineLogOutputs<E, R>) {
  const {otlp: options, app, run, logs, logDrain} = outputs
  const settings = Layer.unwrap(
    Effect.gen(function* () {
      const store = yield* outputs.store
      const otlp = Otlp.otlpDrain(options, app, run)
      yield* Effect.addFinalizer(() =>
        Effect.promise(async () => otlp?.flush()).pipe(Effect.timeout(OTLP_FLUSH_WAIT), Effect.ignore),
      )
      const drain = (context: DrainContext): void => {
        store(context)
        otlp?.(context)
        logDrain?.(context)
      }
      return LogSettings.layer(logs, {drain, host: logDrain, service: 'conciv', environment: app.channel})
    }),
  )
  const effectLogs = Layer.unwrap(
    Effect.map(LogSettings.Service, (current) =>
      evlogLoggerLayer({service: 'conciv-engine', source: 'engine'}, current.log),
    ),
  )
  return loggerLayer().pipe(Layer.provideMerge(effectLogs), Layer.provideMerge(settings))
}
