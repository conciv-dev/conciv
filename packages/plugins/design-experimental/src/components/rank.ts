import type {PropShape} from '../model/nodes.js'
import type {RouteReading} from '../model/route.js'
import {pageComponents, rankComponents} from './ranking.js'
import {catalogSeeds, routeModuleFiles, seededRoutes} from './route-seeds.js'
import type {DeclaredComponent, ImportedComponent, ModuleComponents, UsedComponent} from './read-module.js'
import {
  type Component,
  type ComponentMark,
  type ComponentProp,
  type ComponentRank,
  type ComponentRole,
  type ComponentTier,
  DEFAULT_EXPORT,
  identityKey,
  identityName,
  type RankedCatalog,
  type Ranking,
  type Unresolved,
} from '../model/component.js'

export const CATALOGUED = 200

const MAX_LISTED_PROPS = 6

const MAX_LISTED_UNRESOLVED = 20

const NONE = 0

const ONE = 1

const RELATIVE_MARK = '.'

const TIER_ORDER: readonly ComponentTier[] = ['kit', 'app']

const UNPLACED = TIER_ORDER.length

const ROLE_ORDER: readonly ComponentRole[] = ['part', 'page']

const UNSPLIT = ROLE_ORDER.indexOf('part')

const MARK_ORDER: readonly (ComponentMark | null)[] = ['prefer', null, 'do-not-use']

export type ComponentMarks = Readonly<Record<string, ComponentMark>>

type Accrued = {
  name: string
  pkg: string | null
  version: string | null
  exported: string | null
  exports: boolean
  file: string | null
  specifiers: Map<string, number>
  importers: Set<string>
  renders: number
  props: Map<string, {kind: PropShape['kind']; uses: number}>
}

const accrue = (held: Map<string, Accrued>, key: string, name: string, pkg: string | null): Accrued => {
  const found = held.get(key)
  if (found !== undefined) return found
  const made: Accrued = {
    name,
    pkg,
    version: null,
    exported: name,
    exports: false,
    file: null,
    specifiers: new Map(),
    importers: new Set(),
    renders: NONE,
    props: new Map(),
  }
  held.set(key, made)
  return made
}

const countSpecifier = (one: Accrued, specifier: string): void => {
  one.specifiers.set(specifier, (one.specifiers.get(specifier) ?? NONE) + ONE)
}

const accrueDeclared = (input: {
  readonly held: Map<string, Accrued>
  readonly module: ModuleComponents
  readonly declared: DeclaredComponent
}): void => {
  const {declared} = input
  const name = identityName(declared)
  const one = accrue(input.held, identityKey({name, pkg: null}), name, null)
  one.file = one.file ?? input.module.file
  if (declared.exported === null) {
    if (!one.exports) one.exported = null
    return
  }
  one.exported = declared.exported
  one.exports = true
}

const accrueImported = (input: {
  readonly held: Map<string, Accrued>
  readonly module: ModuleComponents
  readonly imported: ImportedComponent
}): void => {
  const {imported} = input
  const name = identityName(imported)
  const one = accrue(input.held, identityKey({name, pkg: imported.pkg}), name, imported.pkg)
  one.importers.add(input.module.file)
  one.file = one.file ?? imported.file
  one.exported = imported.exported === DEFAULT_EXPORT ? one.exported : imported.exported
  one.exports = true
  countSpecifier(one, imported.specifier)
}

const accrueProps = (one: Accrued, props: UsedComponent['props']): void => {
  for (const prop of props) {
    const seen = one.props.get(prop.name)
    if (seen === undefined) one.props.set(prop.name, {kind: prop.kind, uses: ONE})
    else seen.uses += ONE
  }
}

const accrueUsed = (input: {readonly held: Map<string, Accrued>; readonly used: UsedComponent}): void => {
  const {used} = input
  const name = identityName(used)
  const one = accrue(input.held, identityKey({name, pkg: used.pkg}), name, used.pkg)
  one.renders += ONE
  one.file = one.file ?? used.file
  one.version = one.version ?? used.version
  countSpecifier(one, used.specifier)
  accrueProps(one, used.props)
}

const accrueModule = (held: Map<string, Accrued>, module: ModuleComponents, route: boolean): void => {
  for (const declared of module.declared)
    if (declared.exported !== null || route) accrueDeclared({held, module, declared})
  for (const imported of module.imported) accrueImported({held, module, imported})
  for (const used of module.used) if (used.exported !== null || route) accrueUsed({held, used})
}

const mostWritten = (specifiers: ReadonlyMap<string, number>): readonly string[] =>
  [...specifiers.entries()].toSorted((one, other) => other[1] - one[1]).map(([specifier]) => specifier)

const specifierFor = (one: Accrued): string => {
  const written = mostWritten(one.specifiers)
  if (one.pkg !== null) return written[NONE] ?? one.pkg
  if (one.file !== null) return one.file
  const portable = written.find((specifier) => !specifier.startsWith(RELATIVE_MARK))
  return portable ?? written[NONE] ?? one.name
}

const tierFor = (one: Accrued): ComponentTier | null => {
  if (one.pkg !== null) return 'kit'
  return one.file === null ? null : 'app'
}

const tierPlace = (tier: ComponentTier | null): number => (tier === null ? UNPLACED : TIER_ORDER.indexOf(tier))

export const importLineFor = (input: {
  readonly name: string
  readonly exported: string
  readonly specifier: string
}): string => {
  if (input.exported === DEFAULT_EXPORT) return `import ${input.name} from '${input.specifier}'`
  if (input.exported === input.name) return `import {${input.name}} from '${input.specifier}'`
  return `import {${input.exported} as ${input.name}} from '${input.specifier}'`
}

const sayLocal = (input: {readonly name: string; readonly file: string | null}): string =>
  `${input.name} is declared inside ${input.file ?? 'the route it belongs to'} and is not exported, so this catalog knows it and no import line reaches it: render it where it is declared, or move it to a module of its own and export it`

const propsFor = (one: Accrued): readonly ComponentProp[] =>
  [...one.props.entries()]
    .map(([name, prop]): ComponentProp => ({name, kind: prop.kind, uses: prop.uses}))
    .toSorted((first, second) => second.uses - first.uses || first.name.localeCompare(second.name))

const componentFrom = (input: {
  readonly one: Accrued
  readonly mark: ComponentMark | null
  readonly rank: ComponentRank
  readonly role: ComponentRole | null
}): Component => {
  const {one} = input
  const specifier = specifierFor(one)
  const tier = tierFor(one)
  return {
    standing: 'in-use',
    name: one.name,
    role: input.role,
    tier,
    specifier,
    pkg: one.pkg,
    version: one.version,
    file: one.file,
    exported: one.exported,
    unresolved: tier === null ? specifier : null,
    importLine: one.exported === null ? null : importLineFor({name: one.name, exported: one.exported, specifier}),
    why: one.exported === null ? sayLocal({name: one.name, file: one.file}) : null,
    props: [...propsFor(one)],
    imports: one.importers.size,
    renders: one.renders,
    rank: input.rank,
    mark: input.mark,
  }
}

const rolePlace = (role: ComponentRole | null): number => (role === null ? UNSPLIT : ROLE_ORDER.indexOf(role))

const ranked = (components: readonly Component[]): readonly Component[] =>
  [...components].toSorted(
    (first, second) =>
      MARK_ORDER.indexOf(first.mark) - MARK_ORDER.indexOf(second.mark) ||
      rolePlace(first.role) - rolePlace(second.role) ||
      tierPlace(first.tier) - tierPlace(second.tier) ||
      second.rank.score - first.rank.score ||
      second.renders - first.renders ||
      second.imports - first.imports ||
      first.name.localeCompare(second.name),
  )

const shortened = (component: Component): Component => ({
  ...component,
  props: component.props.slice(NONE, MAX_LISTED_PROPS),
})

const KEY_MARK = '#'

const noRank = (routes: boolean): ComponentRank => ({score: NONE, usedBy: NONE, routes: routes ? NONE : null})

export const readUnresolved = (modules: readonly ModuleComponents[]): readonly Unresolved[] => {
  const held = new Map<string, Unresolved>()
  for (const module of modules)
    for (const one of module.unresolved) held.set(`${one.file}${KEY_MARK}${one.specifier}`, one)
  return [...held.values()]
}

const listedUnresolved = (modules: readonly ModuleComponents[]): Unresolved[] =>
  readUnresolved(modules).slice(NONE, MAX_LISTED_UNRESOLVED)

export type CatalogReading = {
  readonly modules: readonly ModuleComponents[]
  readonly marks: ComponentMarks
  readonly ranking: Ranking
  readonly reading: RouteReading
}

type ReadCatalog = {
  readonly components: readonly Component[]
  readonly seeds: RankedCatalog['seeds']
}

const readCatalog = (input: CatalogReading): ReadCatalog => {
  const held = new Map<string, Accrued>()
  const routes = routeModuleFiles({modules: input.modules, reading: input.reading})
  for (const module of input.modules) accrueModule(held, module, routes.has(module.file))
  const seeded = seededRoutes({modules: input.modules, reading: input.reading})
  const ranks = rankComponents({
    modules: input.modules,
    ranking: input.ranking,
    nodes: [...held.keys()],
    routes: seeded.routes,
  })
  const pages = pageComponents(seeded.routes)
  const split = seeded.routes.length > NONE
  return {
    components: ranked(
      [...held.entries()].map(([key, one]) =>
        componentFrom({
          one,
          mark: input.marks[one.name] ?? null,
          rank: ranks.get(key) ?? noRank(split),
          role: split ? (pages.has(key) ? 'page' : 'part') : null,
        }),
      ),
    ),
    seeds: catalogSeeds(seeded),
  }
}

export const listedCatalog = (input: CatalogReading & {readonly limit: number}): RankedCatalog => {
  const {components: all, seeds} = readCatalog(input)
  const components = all.slice(NONE, input.limit)
  return {
    components: components.map(shortened),
    available: [],
    rest: all.length - components.length,
    total: all.length,
    unresolved: listedUnresolved(input.modules),
    ranking: input.ranking,
    seeds,
  }
}

export const shownComponent = (input: CatalogReading & {readonly name: string}): RankedCatalog => {
  const {components: all, seeds} = readCatalog(input)
  const wanted = input.name.toLowerCase()
  const found =
    all.find((component) => component.name === input.name) ??
    all.find((component) => component.name.toLowerCase() === wanted)
  const components = found === undefined ? [] : [found]
  return {
    components,
    available: [],
    rest: all.length - components.length,
    total: all.length,
    unresolved: listedUnresolved(input.modules),
    ranking: input.ranking,
    seeds,
  }
}
