import type {
  Component,
  ComponentCatalog,
  ComponentMark,
  ComponentProp,
  ComponentTier,
  Unresolved,
} from '../model/component.js'
import type {PropShape} from '../model/nodes.js'
import {DEFAULT_EXPORT, type ModuleComponents} from './read-module.js'

const MAX_LISTED_PROPS = 6

const MAX_LISTED_UNRESOLVED = 20

const NONE = 0

const ONE = 1

const KEY_MARK = '#'

const RELATIVE_MARK = '.'

const TIER_ORDER: readonly ComponentTier[] = ['kit', 'app', 'other']

const MARK_ORDER: readonly (ComponentMark | null)[] = ['prefer', null, 'do-not-use']

export type ComponentMarks = Readonly<Record<string, ComponentMark>>

type Accrued = {
  name: string
  pkg: string | null
  version: string | null
  exported: string
  file: string | null
  specifiers: Map<string, number>
  importers: Set<string>
  renders: number
  props: Map<string, {kind: PropShape['kind']; uses: number}>
}

const identityName = (each: {readonly name: string; readonly exported: string}): string =>
  each.exported === DEFAULT_EXPORT ? each.name : each.exported

const identityKey = (input: {readonly name: string; readonly pkg: string | null}): string =>
  `${input.pkg ?? ''}${KEY_MARK}${input.name}`

const accrue = (held: Map<string, Accrued>, key: string, name: string, pkg: string | null): Accrued => {
  const found = held.get(key)
  if (found !== undefined) return found
  const made: Accrued = {
    name,
    pkg,
    version: null,
    exported: name,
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

const accrueModule = (held: Map<string, Accrued>, module: ModuleComponents): void => {
  for (const declared of module.declared) {
    const one = accrue(held, identityKey({name: identityName(declared), pkg: null}), identityName(declared), null)
    one.file = one.file ?? module.file
    one.exported = declared.exported
  }
  for (const imported of module.imported) {
    const name = identityName(imported)
    const one = accrue(held, identityKey({name, pkg: imported.pkg}), name, imported.pkg)
    one.importers.add(module.file)
    one.exported = imported.exported === DEFAULT_EXPORT ? one.exported : imported.exported
    countSpecifier(one, imported.specifier)
  }
  for (const used of module.used) {
    const name = identityName(used)
    const one = accrue(held, identityKey({name, pkg: used.pkg}), name, used.pkg)
    one.renders += ONE
    one.version = one.version ?? used.version
    countSpecifier(one, used.specifier)
    for (const prop of used.props) {
      const seen = one.props.get(prop.name)
      if (seen === undefined) one.props.set(prop.name, {kind: prop.kind, uses: ONE})
      else seen.uses += ONE
    }
  }
}

const mostWritten = (specifiers: ReadonlyMap<string, number>): readonly string[] =>
  [...specifiers.entries()].toSorted((one, other) => other[1] - one[1]).map(([specifier]) => specifier)

const specifierFor = (one: Accrued): string => {
  const written = mostWritten(one.specifiers)
  if (one.pkg !== null) return written[NONE] ?? one.pkg
  const portable = written.find((specifier) => !specifier.startsWith(RELATIVE_MARK))
  return portable ?? one.file ?? written[NONE] ?? one.name
}

const tierFor = (one: Accrued): ComponentTier => {
  if (one.pkg !== null) return 'kit'
  return one.file === null ? 'other' : 'app'
}

const importLineFor = (input: {
  readonly name: string
  readonly exported: string
  readonly specifier: string
}): string => {
  if (input.exported === DEFAULT_EXPORT) return `import ${input.name} from '${input.specifier}'`
  if (input.exported === input.name) return `import {${input.name}} from '${input.specifier}'`
  return `import {${input.exported} as ${input.name}} from '${input.specifier}'`
}

const propsFor = (one: Accrued): readonly ComponentProp[] =>
  [...one.props.entries()]
    .map(([name, prop]): ComponentProp => ({name, kind: prop.kind, uses: prop.uses}))
    .toSorted((first, second) => second.uses - first.uses || first.name.localeCompare(second.name))

const componentFrom = (input: {readonly one: Accrued; readonly mark: ComponentMark | null}): Component => {
  const {one} = input
  const specifier = specifierFor(one)
  return {
    name: one.name,
    tier: tierFor(one),
    specifier,
    pkg: one.pkg,
    version: one.version,
    file: one.file,
    exported: one.exported,
    importLine: importLineFor({name: one.name, exported: one.exported, specifier}),
    props: [...propsFor(one)],
    imports: one.importers.size,
    renders: one.renders,
    mark: input.mark,
  }
}

const ranked = (components: readonly Component[]): readonly Component[] =>
  [...components].toSorted(
    (first, second) =>
      MARK_ORDER.indexOf(first.mark) - MARK_ORDER.indexOf(second.mark) ||
      TIER_ORDER.indexOf(first.tier) - TIER_ORDER.indexOf(second.tier) ||
      second.renders - first.renders ||
      second.imports - first.imports ||
      first.name.localeCompare(second.name),
  )

const shortened = (component: Component): Component => ({
  ...component,
  props: component.props.slice(NONE, MAX_LISTED_PROPS),
})

export const readUnresolved = (modules: readonly ModuleComponents[]): readonly Unresolved[] => {
  const held = new Map<string, Unresolved>()
  for (const module of modules)
    for (const one of module.unresolved) held.set(`${one.file}${KEY_MARK}${one.specifier}`, one)
  return [...held.values()]
}

const listedUnresolved = (modules: readonly ModuleComponents[]): Unresolved[] =>
  readUnresolved(modules).slice(NONE, MAX_LISTED_UNRESOLVED)

export const readCatalog = (input: {
  readonly modules: readonly ModuleComponents[]
  readonly marks: ComponentMarks
}): readonly Component[] => {
  const held = new Map<string, Accrued>()
  for (const module of input.modules) accrueModule(held, module)
  return ranked([...held.values()].map((one) => componentFrom({one, mark: input.marks[one.name] ?? null})))
}

export const listedCatalog = (input: {
  readonly modules: readonly ModuleComponents[]
  readonly marks: ComponentMarks
  readonly limit: number
}): ComponentCatalog => {
  const all = readCatalog(input)
  const components = all.filter((component) => component.tier !== 'other').slice(NONE, input.limit)
  return {
    components: components.map(shortened),
    rest: all.length - components.length,
    total: all.length,
    unresolved: listedUnresolved(input.modules),
  }
}

export const shownComponent = (input: {
  readonly modules: readonly ModuleComponents[]
  readonly marks: ComponentMarks
  readonly name: string
}): ComponentCatalog => {
  const all = readCatalog(input)
  const wanted = input.name.toLowerCase()
  const found =
    all.find((component) => component.name === input.name) ??
    all.find((component) => component.name.toLowerCase() === wanted)
  const components = found === undefined ? [] : [found]
  return {
    components,
    rest: all.length - components.length,
    total: all.length,
    unresolved: listedUnresolved(input.modules),
  }
}
