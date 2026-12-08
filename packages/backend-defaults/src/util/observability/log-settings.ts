import {isEqual} from 'es-toolkit'
import {Context, Effect, Layer, Stream, SubscriptionRef} from 'effect'
import type {EffectiveLogs} from '@conciv/types/config-types'

export interface Interface {
  readonly current: Effect.Effect<EffectiveLogs>
  readonly changes: Stream.Stream<EffectiveLogs>
  readonly follow: (saved: Stream.Stream<EffectiveLogs>) => Effect.Effect<void>
}

export const Service = Context.Service<Interface>('@conciv/LogSettings')

export function layer(initial: EffectiveLogs, apply: (logs: EffectiveLogs) => void) {
  return Layer.effect(
    Service,
    Effect.gen(function* () {
      const scope = yield* Effect.scope
      const ref = yield* SubscriptionRef.make(initial)
      apply(initial)
      return Service.of({
        current: SubscriptionRef.get(ref),
        changes: SubscriptionRef.changes(ref).pipe(Stream.changesWith(isEqual)),
        follow: (saved) =>
          saved.pipe(
            Stream.runForEach((logs) =>
              Effect.sync(() => apply(logs)).pipe(Effect.andThen(SubscriptionRef.set(ref, logs))),
            ),
            Effect.forkIn(scope),
            Effect.asVoid,
          ),
      })
    }),
  )
}
