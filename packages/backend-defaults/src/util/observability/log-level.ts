import {
  Context,
  Effect,
  Layer,
  Logger,
  LogLevel as Severity,
  Ref,
  References,
  Semaphore,
  Stream,
  SubscriptionRef,
} from 'effect'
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

function save(kv: KV.Interface, entries: readonly Saved[]) {
  return Effect.forEach(entries, (entry) => kv.set(entry.key, entry.value), {discard: true})
}

function restored(levels: Levels, side: Side, value: unknown): Levels {
  const parsed = LogLevelSchema.safeParse(value)
  return parsed.success ? {...levels, [side]: parsed.data} : levels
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
      const serial = yield* Semaphore.make(1)
      const persist = (entries: readonly Saved[]) =>
        Ref.modify(store, (state): [KV.Interface | undefined, SaveState] =>
          state.kv === undefined ? [undefined, {...state, pending: [...state.pending, ...entries]}] : [state.kv, state],
        ).pipe(Effect.flatMap((kv) => (kv === undefined ? Effect.void : save(kv, entries))))
      return Service.of({
        get: SubscriptionRef.get(ref),
        set: (level, scope) =>
          SubscriptionRef.update(ref, (levels) => apply(levels, level, scope)).pipe(
            Effect.andThen(persist(sidesIn(scope).map((side) => ({key: savedKey(side), value: level})))),
            serial.withPermit,
          ),
        setRedact: (redact) =>
          SubscriptionRef.update(ref, (levels) => ({...levels, redact})).pipe(
            Effect.andThen(persist([{key: REDACT_KEY, value: redact}])),
            serial.withPermit,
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
            const unset = sides.filter((side) => !pending.some((entry) => entry.key === savedKey(side)))
            if (restore.levels)
              yield* Effect.forEach(unset, (side) =>
                kv
                  .get(savedKey(side))
                  .pipe(
                    Effect.flatMap((value) => SubscriptionRef.update(ref, (levels) => restored(levels, side, value))),
                  ),
              )
            const redact =
              restore.redact && !pending.some((entry) => entry.key === REDACT_KEY)
                ? yield* kv.get(REDACT_KEY)
                : undefined
            if (typeof redact === 'boolean') yield* SubscriptionRef.update(ref, (levels) => ({...levels, redact}))
            yield* save(kv, pending)
          }).pipe(serial.withPermit),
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
