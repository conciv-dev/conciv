import {Effect, Ref} from 'effect'
import type {MappingStore} from '../services/mapping-store.js'
import type {DesignRef} from './schemas.js'

export type FramedTarget = {readonly route: string; readonly designs: readonly DesignRef[]}

export type Targets = {
  readonly remember: (target: FramedTarget) => Effect.Effect<void>
  readonly recall: (route: string) => Effect.Effect<readonly DesignRef[]>
}

const NOTHING_HELD = 0

export const makeTargets = (store: MappingStore): Effect.Effect<Targets> =>
  Effect.gen(function* () {
    const known = yield* Ref.make<ReadonlyMap<string, readonly DesignRef[]>>(new Map())
    return {
      remember: (target) => Ref.update(known, (map) => new Map(map).set(target.route, target.designs)),
      recall: (route) =>
        Effect.gen(function* () {
          const held = yield* Effect.map(Ref.get(known), (map) => map.get(route) ?? [])
          if (held.length > NOTHING_HELD) return held
          return yield* store.designsFor(route).pipe(Effect.orElseSucceed(() => []))
        }),
    } satisfies Targets
  })
