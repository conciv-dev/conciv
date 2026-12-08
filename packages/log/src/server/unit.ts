import {Cause, Context, Effect, Exit, Option, Stream, type Fiber, type ManagedRuntime} from 'effect'
import type {AuditableLogger} from 'evlog'
import {EvlogLogger, withLogger, type WithLoggerOptions} from 'evlog/effect'
import {createLoggerStorage} from 'evlog/toolkit/storage'
import {Log, type LogFailure, type LogFields} from '../effect-api.js'
import {evlogLoggerLayer, type EvlogWrite} from '../effect-log.js'
import type {PlainLog} from '../plain-api.js'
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

export const UnitPrefix = Context.Reference<string | undefined>('@conciv/UnitPrefix', {defaultValue: () => undefined})

function openWhileRunning(settings: LogSettings.Interface) {
  return <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(Effect.service(EvlogLogger), (logger) => {
      settings.openUnits.add(logger)
      return Effect.ensuring(
        effect,
        Effect.sync(() => {
          LogSettings.discardUnitWithNothingToSay(logger, settings.read())
          settings.openUnits.delete(logger)
        }),
      )
    })
}

export function unit(action: string, options: UnitOptions = {}) {
  return <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R | LogSettings.Interface> =>
    Effect.flatMap(LogSettings.Service, (settings) =>
      Effect.flatMap(Effect.service(UnitPrefix), (prefix) => {
        if (settings.read().level === 'off') return effect
        const name = prefix === undefined ? action : `${prefix}.${action}`
        const {drain, enrich} = settings.rpc
        return effect.pipe(
          openWhileRunning(settings),
          withLogger(name, {...options, fields: {message: name, ...options.fields}, drain, enrich}),
        )
      }),
    )
}

export function promiseInUnit<A>(run: (signal: AbortSignal) => PromiseLike<A>): Effect.Effect<A, unknown> {
  return Effect.flatMap(Effect.serviceOption(EvlogLogger), (logger) =>
    Effect.tryPromise({try: (signal) => inUnit(logger, () => run(signal)), catch: (error) => error}),
  )
}

function joinOpenUnit<A, E, R>(
  caller: AuditableLogger | undefined,
  effect: Effect.Effect<A, E, R>,
  otherwise: (effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R | LogSettings.Interface>,
): Effect.Effect<A, E, R | LogSettings.Interface> {
  return Effect.flatMap(LogSettings.Service, (settings) =>
    caller !== undefined && settings.openUnits.has(caller)
      ? Effect.provideService(effect, EvlogLogger, caller)
      : otherwise(effect),
  )
}

export function inCurrentUnit(action: string, options: UnitOptions = {}) {
  return <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R | LogSettings.Interface> =>
    joinOpenUnit(currentUnit(), effect, unit(action, options))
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
  readonly logInUnit: (action: string, line: Effect.Effect<void>) => void
  readonly runInCurrentUnit: <A, E>(effect: Effect.Effect<A, E, R>, options?: RunOptions) => Promise<A>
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
  action: (event: A) => string,
  events: Stream.Stream<A, E, R>,
  handle: (event: A) => Effect.Effect<void, never, R>,
): Effect.Effect<void, E, R | LogSettings.Interface> {
  return Stream.runForEach(events, (event) => handle(event).pipe(unit(action(event))))
}

function logOutsideEngine(
  host: EvlogWrite,
  action: string,
  line: Effect.Effect<void>,
  cause: Cause.Cause<unknown>,
): void {
  Effect.runFork(line.pipe(Effect.provide(evlogLoggerLayer({action, unitNotRun: Cause.pretty(cause)}, host))))
}

export function makeUnitRuntime<R>(
  runner: UnitRunner<R | LogSettings.Interface>,
  host: EvlogWrite,
): UnitRuntime<R | LogSettings.Interface> {
  return {
    runUnit: (action, effect, options = {}) =>
      runner.runPromise(effect.pipe(inCurrentUnit(action, options)), {signal: options.signal}),
    runUnitExit: (action, effect, options = {}) =>
      runner.runPromiseExit(effect.pipe(inCurrentUnit(action, options)), {signal: options.signal}),
    runSyncInCurrentUnit: (effect) => runner.runSync(joinOpenUnit(currentUnit(), effect, (alone) => alone)),
    logInUnit: (action, line) => {
      void runner.runPromiseExit(line.pipe(inCurrentUnit(action))).then((exit) => {
        if (Exit.isFailure(exit)) logOutsideEngine(host, action, line, exit.cause)
      })
    },
    runInCurrentUnit: (effect, options = {}) =>
      runner.runPromise(
        joinOpenUnit(currentUnit(), effect, (alone) => alone),
        {signal: options.signal},
      ),
    runOwnUnit: (action, effect, options = {}) =>
      runner.runPromise(effect.pipe(unit(action, options)), {signal: options.signal}),
    forkUnit: (action, effect, options) => runner.runFork(effect.pipe(unit(action, options))),
    startOutsideUnits: (effect) => outsideUnit(() => runner.runPromise(effect)),
    forkEach: (action, events, handle) => runner.runFork(eachInUnit(() => action, events, handle)),
  }
}

export function contextUnitRuntime<R>(
  context: Context.Context<R | LogSettings.Interface>,
): UnitRuntime<R | LogSettings.Interface> {
  return makeUnitRuntime(
    {
      runFork: Effect.runForkWith(context),
      runPromise: Effect.runPromiseWith(context),
      runPromiseExit: Effect.runPromiseExitWith(context),
      runSync: Effect.runSyncWith(context),
    },
    Context.get(context, LogSettings.Service).host,
  )
}

export function unitLog(units: Pick<UnitRuntime<LogSettings.Interface>, 'runSyncInCurrentUnit'>): PlainLog {
  return {
    trace: (message: string, fields?: LogFields) => units.runSyncInCurrentUnit(Log.trace(message, fields)),
    debug: (message: string, fields?: LogFields) => units.runSyncInCurrentUnit(Log.debug(message, fields)),
    info: (message: string, fields?: LogFields) => units.runSyncInCurrentUnit(Log.info(message, fields)),
    warn: (message: string, fields?: LogFields) => units.runSyncInCurrentUnit(Log.warn(message, fields)),
    error: (message: string, failure?: LogFailure) => units.runSyncInCurrentUnit(Log.error(message, failure)),
    fatal: (message: string, failure?: LogFailure) => units.runSyncInCurrentUnit(Log.fatal(message, failure)),
  }
}
