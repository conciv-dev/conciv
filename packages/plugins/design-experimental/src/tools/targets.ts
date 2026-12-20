import {Effect, Ref} from 'effect'
import type {MappingStore, MappingTarget} from '../services/mapping-store.js'
import type {DesignRef} from './schemas.js'

export type Targets = {
  readonly remember: (target: MappingTarget) => Effect.Effect<void>
  readonly recall: (route: string) => Effect.Effect<DesignRef | null>
}

export const makeTargets = (store: MappingStore): Effect.Effect<Targets> =>
  Effect.gen(function* () {
    const known = yield* Ref.make<ReadonlyMap<string, DesignRef>>(new Map())
    return {
      remember: (target) => Ref.update(known, (map) => new Map(map).set(target.route, target.design)),
      recall: (route) =>
        Effect.gen(function* () {
          const held = yield* Effect.map(Ref.get(known), (map) => map.get(route) ?? null)
          if (held !== null) return held
          return yield* store.designFor(route).pipe(Effect.orElseSucceed(() => null))
        }),
    } satisfies Targets
  })
