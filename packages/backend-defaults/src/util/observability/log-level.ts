import {Context, Effect, Layer, Logger, LogLevel as Severity, References, Stream, SubscriptionRef} from 'effect'
import type {LogLevel} from '@conciv/types/config-types'
import {createLogLevelState, transitionLogLevel, type LevelScope, type Levels} from './log-level-machine.js'

export interface Interface {
  readonly get: Effect.Effect<Levels>
  readonly save: (level: LogLevel, scope: LevelScope) => Effect.Effect<void>
  readonly override: (level: LogLevel, scope: LevelScope) => Effect.Effect<void>
  readonly follow: <E>(saved: Stream.Stream<LogLevel, E>) => Effect.Effect<void, E>
  readonly changes: Stream.Stream<Levels>
  readonly enabled: (severity: Severity.LogLevel, side: 'engine' | 'widget') => boolean
}

export const Service = Context.Service<Interface>('@conciv/LogLevel')

const minimums = {
  off: 'None',
  error: 'Error',
  warn: 'Warn',
  info: 'Info',
  debug: 'Debug',
  trace: 'Trace',
} as const satisfies Record<LogLevel, Severity.LogLevel>

function sameLevels(left: Levels, right: Levels): boolean {
  return left.engine === right.engine && left.widget === right.widget
}

export function layer(initial: LogLevel) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const ref = yield* SubscriptionRef.make(createLogLevelState(initial))
      return Service.of({
        get: Effect.map(SubscriptionRef.get(ref), (state) => state.levels),
        save: (level, scope) =>
          SubscriptionRef.update(ref, (state) => transitionLogLevel(state, {type: 'saved', level, scope})),
        override: (level, scope) =>
          SubscriptionRef.update(ref, (state) => transitionLogLevel(state, {type: 'overridden', level, scope})),
        follow: (saved) =>
          Stream.runForEach(saved, (level) =>
            SubscriptionRef.update(ref, (state) => transitionLogLevel(state, {type: 'settingChanged', level})),
          ),
        changes: SubscriptionRef.changes(ref).pipe(
          Stream.map((state) => state.levels),
          Stream.changesWith(sameLevels),
        ),
        enabled: (severity, side) =>
          Severity.isGreaterThanOrEqualTo(severity, minimums[SubscriptionRef.getUnsafe(ref).levels[side]]),
      })
    }),
  )
}

export type Enabled = Interface['enabled']

export function gate<Message, Output>(enabled: Enabled, logger: Logger.Logger<Message, Output>) {
  return Logger.make<Message, void>((options) => {
    const source = options.fiber.getRef(References.CurrentLogAnnotations)['source']
    if (enabled(options.logLevel, source === 'client' ? 'widget' : 'engine')) logger.log(options)
  })
}
