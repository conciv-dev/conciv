import {Effect, Option, Stream, type Context, type Exit, type Fiber, type ManagedRuntime} from 'effect'
import type {AuditableLogger} from 'evlog'
import {EvlogLogger, withLogger, type WithLoggerOptions} from 'evlog/effect'
import {createLoggerStorage} from 'evlog/toolkit/storage'
import * as LogSettings from './log-settings.js'

export type UnitOptions = Pick<WithLoggerOptions, 'fields' | 'emit' | 'traceparent' | 'tracestate'>

export type RunOptions = UnitOptions & {readonly signal?: AbortSignal | undefined}

export function unitStorage() {
  return createLoggerStorage('conciv engine unit', 'conciv/engine-unit').storage
}

export function currentUnit(): AuditableLogger | undefined {
  return unitStorage().getStore()
}

export function outsideUnit<A>(run: () => A): A {
  return unitStorage().exit(run)
}

export function inUnit<A>(logger: Option.Option<AuditableLogger>, run: () => A): A {
  return Option.isSome(logger) ? unitStorage().run(logger.value, run) : run()
}

const discardBelowEngineLevel = (settings: LogSettings.Interface) =>
  Effect.flatMap(Effect.service(EvlogLogger), (logger) =>
    Effect.sync(() => LogSettings.discardBelowLevel(logger, settings.read())),
  )

export function unit(action: string, options: UnitOptions = {}) {
  return <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.flatMap(Effect.serviceOption(LogSettings.Service), (found) => {
      if (Option.isNone(found) || found.value.read().level === 'off') return effect
      const settings = found.value
      const {drain, enrich} = settings.rpc
      return effect.pipe(
        Effect.ensuring(discardBelowEngineLevel(settings)),
        withLogger(action, {...options, fields: {message: action, ...options.fields}, drain, enrich}),
      )
    })
}

export function promiseInUnit<A>(run: () => Promise<A>): Effect.Effect<A, unknown> {
  return Effect.flatMap(Effect.serviceOption(EvlogLogger), (logger) =>
    Effect.tryPromise({try: () => inUnit(logger, run), catch: (error) => error}),
  )
}

export function inCurrentUnit(action: string, options: UnitOptions = {}) {
  return <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> => {
    const caller = currentUnit()
    return caller === undefined
      ? effect.pipe(unit(action, options))
      : Effect.provideService(effect, EvlogLogger, caller)
  }
}

export type UnitRunner<R> = Pick<
  ManagedRuntime.ManagedRuntime<R, never>,
  'runFork' | 'runPromise' | 'runPromiseExit' | 'runSync'
>

export type UnitRuntime<R> = {
  readonly runUnit: <A, E>(action: string, effect: Effect.Effect<A, E, R>, options?: RunOptions) => Promise<A>
  readonly runUnitExit: <A, E>(
    action: string,
    effect: Effect.Effect<A, E, R>,
    options?: RunOptions,
  ) => Promise<Exit.Exit<A, E>>
  readonly runSyncInCurrentUnit: <A, E>(effect: Effect.Effect<A, E, R>) => A
  readonly runOwnUnit: <A, E>(action: string, effect: Effect.Effect<A, E, R>, options?: RunOptions) => Promise<A>
  readonly forkUnit: <A, E>(action: string, effect: Effect.Effect<A, E, R>, options?: UnitOptions) => Fiber.Fiber<A, E>
  readonly startOutsideUnits: <A, E>(effect: Effect.Effect<A, E, R>) => Promise<A>
  readonly forkEach: <A, E>(
    action: string,
    events: Stream.Stream<A, E, R>,
    handle: (event: A) => Effect.Effect<void, never, R>,
  ) => Fiber.Fiber<void, E>
}

export function eachInUnit<A, E, R>(
  action: string,
  events: Stream.Stream<A, E, R>,
  handle: (event: A) => Effect.Effect<void, never, R>,
): Effect.Effect<void, E, R> {
  return Stream.runForEach(events, (event) => handle(event).pipe(unit(action)))
}

export function makeUnitRuntime<R>(runner: UnitRunner<R>): UnitRuntime<R> {
  return {
    runUnit: (action, effect, options = {}) =>
      runner.runPromise(effect.pipe(inCurrentUnit(action, options)), {signal: options.signal}),
    runUnitExit: (action, effect, options = {}) =>
      runner.runPromiseExit(effect.pipe(inCurrentUnit(action, options)), {signal: options.signal}),
    runSyncInCurrentUnit: (effect) => {
      const caller = currentUnit()
      return runner.runSync(caller === undefined ? effect : Effect.provideService(effect, EvlogLogger, caller))
    },
    runOwnUnit: (action, effect, options = {}) =>
      runner.runPromise(effect.pipe(unit(action, options)), {signal: options.signal}),
    forkUnit: (action, effect, options) => runner.runFork(effect.pipe(unit(action, options))),
    startOutsideUnits: (effect) => outsideUnit(() => runner.runPromise(effect)),
    forkEach: (action, events, handle) => runner.runFork(eachInUnit(action, events, handle)),
  }
}

export function contextUnitRuntime<R>(context: Context.Context<R>): UnitRuntime<R> {
  return makeUnitRuntime({
    runFork: Effect.runForkWith(context),
    runPromise: Effect.runPromiseWith(context),
    runPromiseExit: Effect.runPromiseExitWith(context),
    runSync: Effect.runSyncWith(context),
  })
}
