import type {SeedSource} from './component.js'

export type DeclaredRoute = {
  readonly path: string
  readonly kind: 'page' | 'layout'
  readonly file: string | null
}

export type ObservedRoute = {
  readonly route: string
  readonly components: readonly string[]
}

export type RouteReading =
  | {readonly source: 'declared'; readonly declared: readonly DeclaredRoute[]}
  | {readonly source: 'observed'; readonly observed: readonly ObservedRoute[]}
  | {readonly source: null; readonly unseeded: string}

export type RouteSeed = {
  readonly route: string
  readonly components: readonly string[]
}

export type SeededRoutes = {
  readonly routes: readonly RouteSeed[]
  readonly source: SeedSource | null
  readonly unseeded: string | null
}
