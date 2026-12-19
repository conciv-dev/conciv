import {Effect, Ref} from 'effect'
import type {MappingTarget} from '../services/mapping-store.js'
import type {DesignRef} from './schemas.js'

export type Targets = {
  readonly remember: (target: MappingTarget) => Effect.Effect<void>
  readonly recall: (route: string) => Effect.Effect<DesignRef | null>
}

export const makeTargets: Effect.Effect<Targets> = Effect.gen(function* () {
  const known = yield* Ref.make<ReadonlyMap<string, DesignRef>>(new Map())
  return {
    remember: (target) => Ref.update(known, (map) => new Map(map).set(target.route, target.design)),
    recall: (route) => Effect.map(Ref.get(known), (map) => map.get(route) ?? null),
  } satisfies Targets
})
