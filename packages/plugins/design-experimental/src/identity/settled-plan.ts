import {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Mapping} from '../model/mapping.js'
import type {MappingStore} from '../services/mapping-store.js'

export const settledMappings = (store: MappingStore): Effect.Effect<readonly (Mapping | null)[], DesignError> =>
  Effect.gen(function* () {
    const routes = yield* store.observedRoutes()
    const read = yield* Effect.forEach(routes, (observed) =>
      Effect.flatMap(store.designsFor(observed.route), (designs) =>
        Effect.forEach(designs, (design) => store.read({route: observed.route, design})),
      ),
    )
    return read.flat()
  })
