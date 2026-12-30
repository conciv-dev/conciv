import {Effect} from 'effect'
import {NO_ROUTE_KNOWLEDGE} from './route-seeds.js'
import type {MappingStore} from '../services/mapping-store.js'
import type {DeclaredRoute, RouteReading} from '../model/route.js'
import {Definition as TanstackDefinition} from '@conciv/plugin-tanstack/rpc'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'

const NOTHING_OBSERVED = 0

const unseeded = (reason: string): RouteReading => ({source: null, unseeded: reason})

const declaredReading = (routes: readonly DeclaredRoute[]): RouteReading => ({source: 'declared', declared: routes})

const observedReading = (store: MappingStore): Effect.Effect<RouteReading> =>
  store.observedRoutes().pipe(
    Effect.map((observed): RouteReading =>
      observed.length === NOTHING_OBSERVED ? unseeded(NO_ROUTE_KNOWLEDGE) : {source: 'observed', observed},
    ),
    Effect.orElseSucceed((): RouteReading => unseeded(NO_ROUTE_KNOWLEDGE)),
  )

export type RouteReader = () => Effect.Effect<RouteReading>

export const routeReader = (input: {readonly rpc: PluginContext['rpc']; readonly store: MappingStore}): RouteReader => {
  const tanstack = input.rpc(TanstackDefinition)
  return () =>
    tanstack.routeManifest().pipe(
      Effect.map(declaredReading),
      Effect.catch((failure) =>
        failure.type === 'MANIFEST_UNREADABLE'
          ? Effect.succeed(unseeded(failure.message))
          : observedReading(input.store),
      ),
    )
}
