import type {CssomNode} from '../model/nodes.js'
import type {Declaration} from '../model/declaration.js'
import type {CssHarvest, DeclaredToken, Use, Utility} from './css-harvest.js'

const CUSTOM_PROPERTY = '--'

const CONTAINER_PROPERTY = 'container'

const VAR_USE = /var\(\s*(--[\w-]+)/g

const SINGLE_CLASS = /^\.((?:[\w-]|\\.)+)$/

const ESCAPED = /\\(.)/g

const ONCE = 1

const NONE = 0

const SEPARATOR = '\u0000'

const NO_CONDITION = ''

const ANY_SCHEME = 'any' as const

const READ_FROM_THE_PAGE = 'cssom' as const

const resolvedAt = (key: string): string => `resolved at ${key}`

const declaredIn = (nodes: readonly CssomNode[]): readonly DeclaredToken[] => {
  const held = new Map<string, DeclaredToken>()
  for (const node of nodes)
    for (const [name, value] of Object.entries(node.variables ?? {})) {
      const key = `${name}${SEPARATOR}${value}`
      if (held.has(key)) continue
      held.set(key, {
        name,
        value,
        scheme: ANY_SCHEME,
        condition: resolvedAt(node.key),
        source: resolvedAt(node.key),
        from: READ_FROM_THE_PAGE,
      })
    }
  return [...held.values()]
}

const usesIn = (nodes: readonly CssomNode[]): readonly Use[] => {
  const held = new Map<string, Use>()
  for (const node of nodes)
    for (const declaration of node.declarations)
      for (const found of declaration.value.matchAll(VAR_USE)) {
        const name = found[1]
        if (name === undefined) continue
        held.set(`${name}${SEPARATOR}${declaration.property}`, {name, property: declaration.property})
      }
  return [...held.values()]
}

const readUtility = (rule: ReadonlyMap<string, Declaration>): readonly Utility[] => {
  if (rule.size !== ONCE) return []
  const [only] = rule.values()
  if (only === undefined || only.property.startsWith(CUSTOM_PROPERTY)) return []
  const written = SINGLE_CLASS.exec((only.selector ?? NO_CONDITION).trim())?.[1]
  if (written === undefined) return []
  return [
    {
      className: written.replaceAll(ESCAPED, '$1'),
      property: only.property,
      value: only.value.trim(),
      condition: NO_CONDITION,
      source: only.sheet ?? NO_CONDITION,
    },
  ]
}

const utilitiesIn = (nodes: readonly CssomNode[]): readonly Utility[] => {
  const held = new Map<string, Map<string, Declaration>>()
  for (const node of nodes)
    for (const declaration of node.declarations) {
      if (declaration.sheet === undefined || declaration.selector === undefined) continue
      const key = `${declaration.sheet}${SEPARATOR}${String(declaration.order)}`
      const rule = held.get(key) ?? new Map<string, Declaration>()
      if (!rule.has(declaration.property)) rule.set(declaration.property, declaration)
      held.set(key, rule)
    }
  return [...held.values()].flatMap(readUtility)
}

const queriesContainers = (nodes: readonly CssomNode[]): boolean =>
  nodes.some(
    (node) =>
      node.container !== null ||
      node.declarations.some((declaration) => declaration.property.startsWith(CONTAINER_PROPERTY)),
  )

const harvestReading = (nodes: readonly CssomNode[]): CssHarvest => ({
  declared: declaredIn(nodes),
  utilities: utilitiesIn(nodes),
  uses: usesIn(nodes),
  conditions: [],
  unread: [],
  containerQueries: queriesContainers(nodes),
})

export type ReadingAccount = {
  readonly nodes: number
  readonly carrying: number
  readonly declared: number
  readonly utilities: number
  readonly uses: number
}

export type ReadReading = {readonly harvest: CssHarvest; readonly account: ReadingAccount}

export const readReading = (input: {readonly nodes: readonly CssomNode[]}): ReadReading => {
  const harvest = harvestReading(input.nodes)
  return {
    harvest,
    account: {
      nodes: input.nodes.length,
      carrying: input.nodes.filter((node) => Object.keys(node.variables ?? {}).length > NONE).length,
      declared: harvest.declared.length,
      utilities: harvest.utilities.length,
      uses: harvest.uses.length,
    },
  }
}
