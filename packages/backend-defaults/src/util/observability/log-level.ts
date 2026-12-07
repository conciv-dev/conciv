import {Context, Effect, Layer, Logger, LogLevel as Severity, Ref, References, Stream, SubscriptionRef} from 'effect'
import type {KV} from '@conciv/backend-app-api'
import {LogLevelSchema, type LogLevel} from '@conciv/types/config-types'

export type Levels = {readonly engine: LogLevel; readonly widget: LogLevel; readonly redact: boolean}

export type LevelScope = 'engine' | 'widget' | 'all'

export type Restore = {readonly levels: boolean; readonly redact: boolean}

export interface Interface {
  readonly get: Effect.Effect<Levels>
  readonly set: (level: LogLevel, scope: LevelScope) => Effect.Effect<void>
  readonly setRedact: (redact: boolean) => Effect.Effect<void>
  readonly changes: Stream.Stream<Levels>
  readonly enabled: (severity: Severity.LogLevel, side: Side) => boolean
  readonly redacting: () => boolean
  readonly bind: (kv: KV.Interface, restore: Restore) => Effect.Effect<void>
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

const REDACT_KEY = 'conciv:log-redact'

function sidesIn(scope: LevelScope): readonly Side[] {
  return scope === 'all' ? sides : [scope]
}

type Saved = {readonly key: string; readonly value: LogLevel | boolean}

type SaveState = {readonly kv: KV.Interface | undefined; readonly pending: readonly Saved[]}

type Restorable = {readonly key: string; readonly restore: (levels: Levels, value: unknown) => Levels}

function restoredLevel(side: Side): Restorable {
  return {
    key: savedKey(side),
    restore: (levels, value) => {
      const parsed = LogLevelSchema.safeParse(value)
      return parsed.success ? {...levels, [side]: parsed.data} : levels
    },
  }
}

const restoredRedact: Restorable = {
  key: REDACT_KEY,
  restore: (levels, value) => (typeof value === 'boolean' ? {...levels, redact: value} : levels),
}

function restorables(restore: Restore): readonly Restorable[] {
  return [...(restore.levels ? sides.map(restoredLevel) : []), ...(restore.redact ? [restoredRedact] : [])]
}

function apply(levels: Levels, level: LogLevel, scope: LevelScope): Levels {
  if (scope === 'all') return {...levels, engine: level, widget: level}
  return {...levels, [scope]: level}
}

export function layer(initial: Levels) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const ref = yield* SubscriptionRef.make(initial)
      const store = yield* Ref.make<SaveState>({kv: undefined, pending: []})
      const save = (entries: readonly Saved[]) =>
        Ref.modify(store, (state): [KV.Interface | undefined, SaveState] =>
          state.kv === undefined ? [undefined, {...state, pending: [...state.pending, ...entries]}] : [state.kv, state],
        ).pipe(
          Effect.flatMap((kv) =>
            kv === undefined
              ? Effect.void
              : Effect.forEach(entries, (entry) => kv.set(entry.key, entry.value), {discard: true}),
          ),
        )
      return Service.of({
        get: SubscriptionRef.get(ref),
        set: (level, scope) =>
          SubscriptionRef.update(ref, (levels) => apply(levels, level, scope)).pipe(
            Effect.andThen(save(sidesIn(scope).map((side) => ({key: savedKey(side), value: level})))),
          ),
        setRedact: (redact) =>
          SubscriptionRef.update(ref, (levels) => ({...levels, redact})).pipe(
            Effect.andThen(save([{key: REDACT_KEY, value: redact}])),
          ),
        changes: SubscriptionRef.changes(ref),
        enabled: (severity, side) =>
          Severity.isGreaterThanOrEqualTo(severity, minimums[SubscriptionRef.getUnsafe(ref)[side]]),
        redacting: () => SubscriptionRef.getUnsafe(ref).redact,
        bind: (kv, restore) =>
          Effect.gen(function* () {
            const pending = yield* Ref.modify(store, (state): [readonly Saved[], SaveState] => [
              state.pending,
              {kv, pending: []},
            ])
            const unset = restorables(restore).filter((entry) => !pending.some((saved) => saved.key === entry.key))
            yield* Effect.forEach(unset, (entry) =>
              kv
                .get(entry.key)
                .pipe(Effect.flatMap((value) => SubscriptionRef.update(ref, (levels) => entry.restore(levels, value)))),
            )
            yield* Effect.forEach(pending, (entry) => kv.set(entry.key, entry.value), {discard: true})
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
