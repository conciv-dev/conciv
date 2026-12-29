import type {CatalogSeeds} from '../model/component.js'
import {identityName} from '../model/component.js'
import type {DeclaredRoute, RouteReading, RouteSeed, SeededRoutes} from '../model/route.js'
import type {ModuleComponents} from './read-module.js'

const PATH_MARK = '/'

export const NO_ROUTE_KNOWLEDGE = 'no plugin declares this project routes and no page of it has been measured'

export const NO_ROUTE_COMPONENT = 'the routes this project states name no component this catalog knows'

const sameFile = (one: string, other: string): boolean => {
  const left = one.replaceAll('\\', PATH_MARK)
  const right = other.replaceAll('\\', PATH_MARK)
  return left === right || left.endsWith(`${PATH_MARK}${right}`) || right.endsWith(`${PATH_MARK}${left}`)
}

const topComponents = (module: ModuleComponents): readonly string[] =>
  module.declared.map((each) => identityName(each)).filter((name) => !module.rendered.includes(name))

const declaredIn = (modules: readonly ModuleComponents[], file: string): readonly string[] =>
  modules.filter((module) => sameFile(file, module.file)).flatMap(topComponents)

export const routeModuleFiles = (input: {
  readonly modules: readonly ModuleComponents[]
  readonly reading: RouteReading
}): ReadonlySet<string> => {
  if (input.reading.source !== 'declared') return new Set()
  const stated = input.reading.declared.flatMap((route) => (route.file === null ? [] : [route.file]))
  return new Set(
    input.modules.filter((module) => stated.some((file) => sameFile(file, module.file))).map((module) => module.file),
  )
}

const fromDeclared = (input: {
  readonly modules: readonly ModuleComponents[]
  readonly declared: readonly DeclaredRoute[]
}): readonly RouteSeed[] =>
  input.declared.flatMap((route): readonly RouteSeed[] => {
    if (route.kind !== 'page' || route.file === null) return []
    return [{route: route.path, components: declaredIn(input.modules, route.file)}]
  })

export const seededRoutes = (input: {
  readonly modules: readonly ModuleComponents[]
  readonly reading: RouteReading
}): SeededRoutes => {
  const {reading} = input
  if (reading.source === null) return {routes: [], source: null, unseeded: reading.unseeded}
  const routes =
    reading.source === 'declared'
      ? fromDeclared({modules: input.modules, declared: reading.declared})
      : reading.observed.map((one): RouteSeed => ({route: one.route, components: one.components}))
  const seeding = routes.filter((route) => route.components.length > 0)
  if (seeding.length > 0) return {routes: seeding, source: reading.source, unseeded: null}
  return {routes: [], source: null, unseeded: routes.length > 0 ? NO_ROUTE_COMPONENT : NO_ROUTE_KNOWLEDGE}
}

export const catalogSeeds = (seeded: SeededRoutes): CatalogSeeds => ({
  mode: seeded.routes.length > 0 ? 'personalized' : 'uniform',
  source: seeded.source,
  routes: seeded.routes.map((route) => route.route),
  unseeded: seeded.unseeded,
})
