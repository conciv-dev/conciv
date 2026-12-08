import {Effect, type ManagedRuntime} from 'effect'
import {EvlogLogger, withLogger, type WithLoggerOptions} from 'evlog/effect'
import * as LogSettings from './log-settings.js'

export type UnitOptions = Pick<WithLoggerOptions, 'fields' | 'emit' | 'traceparent' | 'tracestate'>

const discardBelowEngineLevel = Effect.gen(function* () {
  const logger = yield* EvlogLogger
  const settings = yield* LogSettings.Service
  LogSettings.discardBelowLevel(logger, settings.read())
})

export function unit(action: string, options: UnitOptions = {}) {
  return <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R | LogSettings.Interface> =>
    Effect.flatMap(LogSettings.Service, (settings) => {
      if (settings.read().level === 'off') return effect
      const {drain, enrich} = settings.rpc
      return effect.pipe(
        Effect.ensuring(discardBelowEngineLevel.pipe(Effect.provideService(LogSettings.Service, settings))),
        withLogger(action, {...options, drain, enrich}),
      )
    })
}

export type UnitRuntime<R> = Pick<ManagedRuntime.ManagedRuntime<R | LogSettings.Interface, never>, 'runPromise'>

export type RunUnit<R> = <A, E>(
  action: string,
  effect: Effect.Effect<A, E, R | LogSettings.Interface>,
  options?: UnitOptions,
) => Promise<A>

export function makeRunUnit<R>(runtime: UnitRuntime<R>): RunUnit<R> {
  return (action, effect, options) => runtime.runPromise(effect.pipe(unit(action, options)))
}
