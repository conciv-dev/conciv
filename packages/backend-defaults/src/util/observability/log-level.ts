import {Context, Effect, Layer, Logger, LogLevel as Severity, Ref, References, Stream, SubscriptionRef} from 'effect'
import type {KV} from '@conciv/backend-app-api'
import {LogLevelSchema, type LogLevel} from '@conciv/types/config-types'

export type Levels = {readonly engine: LogLevel; readonly widget: LogLevel}

export type LevelScope = 'engine' | 'widget' | 'all'

export interface Interface {
  readonly get: Effect.Effect<Levels>
  readonly set: (level: LogLevel, scope: LevelScope) => Effect.Effect<void>
  readonly changes: Stream.Stream<Levels>
  readonly enabled: (severity: Severity.LogLevel, side: Side) => boolean
  readonly bind: (kv: KV.Interface, restore: boolean) => Effect.Effect<void>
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

type Side = 'engine' | 'widget'

const sides: readonly Side[] = ['engine', 'widget']

const savedKey = (side: Side): string => `conciv:log-level:${side}`

function sidesIn(scope: LevelScope): readonly Side[] {
  return scope === 'all' ? sides : [scope]
}

type Saved = {readonly side: Side; readonly level: LogLevel}

type SaveState = {readonly kv: KV.Interface | undefined; readonly pending: readonly Saved[]}

function save(kv: KV.Interface, chosen: readonly Side[], level: LogLevel) {
  return Effect.forEach(chosen, (side) => kv.set(savedKey(side), level), {discard: true})
}

function restored(levels: Levels, side: Side, value: unknown): Levels {
  const parsed = LogLevelSchema.safeParse(value)
  return parsed.success ? {...levels, [side]: parsed.data} : levels
}

function apply(levels: Levels, level: LogLevel, scope: LevelScope): Levels {
  if (scope === 'all') return {engine: level, widget: level}
  return {...levels, [scope]: level}
}

export function layer(initial: Levels) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const ref = yield* SubscriptionRef.make(initial)
      const store = yield* Ref.make<SaveState>({kv: undefined, pending: []})
      return Service.of({
        get: SubscriptionRef.get(ref),
        set: (level, scope) =>
          SubscriptionRef.update(ref, (levels) => apply(levels, level, scope)).pipe(
            Effect.andThen(
              Ref.modify(store, (state): [KV.Interface | undefined, SaveState] =>
                state.kv === undefined
                  ? [
                      undefined,
                      {...state, pending: [...state.pending, ...sidesIn(scope).map((side) => ({side, level}))]},
                    ]
                  : [state.kv, state],
              ),
            ),
            Effect.flatMap((kv) => (kv === undefined ? Effect.void : save(kv, sidesIn(scope), level))),
          ),
        changes: SubscriptionRef.changes(ref),
        enabled: (severity, side) =>
          Severity.isGreaterThanOrEqualTo(severity, minimums[SubscriptionRef.getUnsafe(ref)[side]]),
        bind: (kv, restore) =>
          Effect.gen(function* () {
            const pending = yield* Ref.modify(store, (state): [readonly Saved[], SaveState] => [
              state.pending,
              {kv, pending: []},
            ])
            const unset = sides.filter((side) => !pending.some((entry) => entry.side === side))
            if (restore)
              yield* Effect.forEach(unset, (side) =>
                kv
                  .get(savedKey(side))
                  .pipe(
                    Effect.flatMap((value) => SubscriptionRef.update(ref, (levels) => restored(levels, side, value))),
                  ),
              )
            yield* Effect.forEach(pending, (entry) => kv.set(savedKey(entry.side), entry.level), {discard: true})
          }),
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
