import {readLengthPx} from '../model/length.js'
import {readLab, statedAlpha} from '../model/paint.js'
import {readRoles, type TokenRole} from '../model/roles.js'
import postcss, {type AtRule, type ChildNode, type Declaration, type Rule} from 'postcss'
import {
  type AuthoredForm,
  type Dialect,
  type ScaleEntry,
  type TokenEntry,
  type TokenScheme,
  type TokenSource,
  type UtilityEntry,
} from '../model/dialect.js'

export type DeclaredToken = {
  readonly name: string
  readonly value: string
  readonly scheme: TokenScheme
  readonly condition: string
  readonly source: string
  readonly from: TokenSource
}

export type Utility = {
  readonly className: string
  readonly property: string
  readonly value: string
  readonly condition: string
  readonly source: string
}

export type Use = {
  readonly name: string
  readonly property: string
}

export type Conditioned = {
  readonly condition: string
  readonly source: string
}

export type Unharvested = {
  readonly source: string
  readonly reason: string
}

export type CssHarvest = {
  readonly declared: readonly DeclaredToken[]
  readonly utilities: readonly Utility[]
  readonly uses: readonly Use[]
  readonly conditions: readonly Conditioned[]
  readonly unread: readonly Unharvested[]
  readonly containerQueries: boolean
}

export type BundlerHarvest = ReadonlyMap<string, CssHarvest>

const NO_HARVEST: CssHarvest = {
  declared: [],
  utilities: [],
  uses: [],
  conditions: [],
  unread: [],
  containerQueries: false,
}

const CUSTOM_PROPERTY = '--'

const LIGHT_DARK = 'light-dark('

const CLOSE = ')'

const AND = ' and '

const NOTHING = 0

const ONCE = 1

const WHERE = ':where('

const ROOT_BASE = /^(?::where\()?\s*(?::root|:host|html)\b/

const SINGLE_CLASS = /^\.((?:[\w-]|\\.)+)$/

const CONDITIONAL_AT_RULES: readonly string[] = ['media', 'container', 'supports']

const MEDIA = 'media'

const NEGATED = 'not'

const ONLY = 'only'

const WORDS = /\s+/

const FEATURE = '('

const SET_ASIDE_EXAMPLES = 3

const SCREENLESS_MEDIUM = /^(?:print|speech|aural|braille|embossed|handheld|projection|tty|tv)$/

const DARK_CONDITION = /prefers-color-scheme:\s*dark|data-theme\s*=\s*['"]?dark/

const LIGHT_CONDITION = /prefers-color-scheme:\s*light|data-theme\s*=\s*['"]?light/

const VAR_USE = /var\(\s*(--[\w-]+)/g

const VAR_ONLY = /^var\(\s*(--[\w-]+)\s*\)$/

const SCALED_VAR = /^calc\(\s*var\(\s*(--[\w-]+)\s*\)\s*\*\s*(-?\d+(?:\.\d+)?)\s*\)$/

const OFFSET_VAR = /^calc\(\s*var\(\s*(--[\w-]+)\s*\)\s+([+-])\s+(\S+)\s*\)$/

const CONTAINER_QUERY = /@container|container-type\s*:|\d(?:cqi|cqw|cqh|cqb|cqmin|cqmax)\b/

const schemeOfCondition = (condition: string): TokenScheme => {
  if (DARK_CONDITION.test(condition)) return 'dark'
  return LIGHT_CONDITION.test(condition) ? 'light' : 'any'
}

const readSchemed = (value: string): readonly {readonly value: string; readonly scheme: TokenScheme}[] => {
  if (!value.startsWith(LIGHT_DARK) || !value.endsWith(CLOSE)) return [{value, scheme: 'any'}]
  const [light, dark, ...rest] = postcss.list.comma(value.slice(LIGHT_DARK.length, -CLOSE.length))
  if (light === undefined || dark === undefined || rest.length > NOTHING) return [{value, scheme: 'any'}]
  return [
    {value: light, scheme: 'light'},
    {value: dark, scheme: 'dark'},
  ]
}

const rootExtra = (selector: string): string | null => {
  const trimmed = selector.trim()
  const matched = ROOT_BASE.exec(trimmed)?.[0]
  if (matched === undefined) return null
  const after = trimmed.slice(matched.length)
  const rest = (matched.startsWith(WHERE) ? after.replace(/\)$/, '') : after).trim()
  return /^[,\s>+~]/.test(rest) ? null : rest
}

const rootCondition = (rule: Rule): string | null => {
  for (const selector of rule.selectors) {
    const extra = rootExtra(selector)
    if (extra !== null) return extra
  }
  return null
}

const wroteCondition = (rule: AtRule): string => `@${rule.name} ${rule.params}`.trim()

const mediumOfQuery = (query: string): string | undefined => {
  const [first, second] = query.trim().split(WORDS)
  return first === ONLY ? second : first
}

const reachesTheScreen = (query: string): boolean => {
  const named = mediumOfQuery(query)
  if (named === undefined || named === NEGATED || named.startsWith(FEATURE)) return true
  return !SCREENLESS_MEDIUM.test(named.toLowerCase())
}

const appliesToScreen = (rule: AtRule): boolean =>
  rule.name !== MEDIA || postcss.list.comma(rule.params).some(reachesTheScreen)

type At = {readonly conditions: readonly string[]; readonly source: string; readonly from: TokenSource}

const joined = (parts: readonly string[]): string => parts.filter((part) => part !== '').join(AND)

const declaredBy = (rule: Rule, at: At): readonly DeclaredToken[] => {
  const selector = rootCondition(rule)
  if (selector === null) return []
  const condition = joined([...at.conditions, selector])
  const fromCondition = schemeOfCondition(condition)
  return rule.nodes.flatMap((node) => {
    if (node.type !== 'decl' || !node.prop.startsWith(CUSTOM_PROPERTY)) return []
    return readSchemed(node.value.trim()).map((schemed) => ({
      name: node.prop,
      value: schemed.value,
      scheme: fromCondition === 'any' ? schemed.scheme : fromCondition,
      condition,
      source: at.source,
      from: at.from,
    }))
  })
}

const TRANSPARENT_MIX = /^color-mix\(\s*in\s+(?:oklab|srgb)\s*,\s*(.+?)\s+(\d+(?:\.\d+)?)%\s*,\s*transparent\s*\)$/i

const supportedMix = (supports: AtRule, property: string): Declaration | null => {
  if (supports.name !== 'supports' || supports.nodes?.length !== ONCE) return null
  if (!/^\(color:\s*color-mix\(/i.test(supports.params)) return null
  const [mix] = supports.nodes
  return mix?.type === 'decl' && mix.prop === property && TRANSPARENT_MIX.test(mix.value) ? mix : null
}

const utilityDeclaration = (rule: Rule): Declaration | null => {
  const [first, supports, ...rest] = rule.nodes
  if (rest.length > NOTHING || first?.type !== 'decl' || first.prop.startsWith(CUSTOM_PROPERTY)) return null
  if (supports === undefined) return first
  return supports.type === 'atrule' ? supportedMix(supports, first.prop) : null
}

const readUtility = (rule: Rule, at: At): readonly Utility[] => {
  if (rule.selectors.length !== ONCE) return []
  const [selector] = rule.selectors
  const read = selector === undefined ? null : SINGLE_CLASS.exec(selector.trim())
  const written = read?.[1]
  if (written === undefined) return []
  const only = utilityDeclaration(rule)
  if (only === null) return []
  return [
    {
      className: written.replaceAll(/\\(.)/g, '$1'),
      property: only.prop,
      value: only.value.trim(),
      condition: joined(at.conditions),
      source: at.source,
    },
  ]
}

type Scoped = {readonly declared: readonly DeclaredToken[]; readonly utilities: readonly Utility[]}

const NO_SCOPED: Scoped = {declared: [], utilities: []}

const declaredWithoutSelector = (node: ChildNode, at: At): readonly DeclaredToken[] => {
  if (node.type !== 'decl' || !node.prop.startsWith(CUSTOM_PROPERTY)) return []
  const condition = joined(at.conditions)
  const fromCondition = schemeOfCondition(condition)
  return readSchemed(node.value.trim()).map((schemed) => ({
    name: node.prop,
    value: schemed.value,
    scheme: fromCondition === 'any' ? schemed.scheme : fromCondition,
    condition,
    source: at.source,
    from: at.from,
  }))
}

const scopedIn = (nodes: readonly ChildNode[], at: At): Scoped =>
  nodes
    .map((node) => {
      if (node.type === 'decl') return {declared: declaredWithoutSelector(node, at), utilities: []}
      if (node.type === 'atrule') {
        const conditional = CONDITIONAL_AT_RULES.includes(node.name)
        if (conditional && !appliesToScreen(node)) return NO_SCOPED
        return scopedIn(node.nodes ?? [], {
          source: at.source,
          from: at.from,
          conditions: conditional ? [...at.conditions, wroteCondition(node)] : at.conditions,
        })
      }
      return node.type === 'rule' ? {declared: declaredBy(node, at), utilities: readUtility(node, at)} : NO_SCOPED
    })
    .reduce(
      (left, right) => ({
        declared: [...left.declared, ...right.declared],
        utilities: [...left.utilities, ...right.utilities],
      }),
      NO_SCOPED,
    )

const usedIn = (decl: Declaration): readonly Use[] =>
  [...decl.value.matchAll(VAR_USE)].flatMap((match) => {
    const name = match[1]
    return name === undefined ? [] : [{name, property: decl.prop}]
  })

type Read = {
  readonly uses: readonly Use[]
  readonly conditions: readonly Conditioned[]
  readonly setAside: readonly string[]
}

const NO_READ: Read = {uses: [], conditions: [], setAside: []}

const bothRead = (left: Read, right: Read): Read => ({
  uses: [...left.uses, ...right.uses],
  conditions: [...left.conditions, ...right.conditions],
  setAside: [...left.setAside, ...right.setAside],
})

const readInside = (nodes: readonly ChildNode[], source: string): Read =>
  nodes
    .map((node): Read => {
      if (node.type === 'decl') return {...NO_READ, uses: usedIn(node)}
      if (node.type === 'rule') return readInside(node.nodes, source)
      if (node.type !== 'atrule') return NO_READ
      if (!CONDITIONAL_AT_RULES.includes(node.name)) return readInside(node.nodes ?? [], source)
      if (!appliesToScreen(node)) return {...NO_READ, setAside: [wroteCondition(node)]}
      const inside = readInside(node.nodes ?? [], source)
      return {...inside, conditions: [{condition: wroteCondition(node), source}, ...inside.conditions]}
    })
    .reduce(bothRead, NO_READ)

const sayAnotherMediumStatesThem = (input: {
  readonly source: string
  readonly setAside: readonly string[]
}): readonly Unharvested[] =>
  input.setAside.length === NOTHING
    ? []
    : [
        {
          source: input.source,
          reason: `this stylesheet states another medium than the screen this reading is of in ${String(input.setAside.length)} of its at-rules, so nothing they declare and no width they state a layout change at was read from them, among them ${input.setAside.slice(NOTHING, SET_ASIDE_EXAMPLES).join(', ')}`,
        },
      ]

const UNPARSED =
  'this stylesheet could not be parsed, so nothing it declares and no width it states a layout change at was read from it'

const sayItWasUnparsed = (cause: unknown): string =>
  cause instanceof Error ? `${UNPARSED}: ${cause.message}` : UNPARSED

export const harvestCss = (input: {
  readonly source: string
  readonly css: string
  readonly from: TokenSource
}): CssHarvest => {
  try {
    const root = postcss.parse(input.css)
    const scoped = scopedIn(root.nodes, {conditions: [], source: input.source, from: input.from})
    const read = readInside(root.nodes, input.source)
    return {
      declared: scoped.declared,
      utilities: scoped.utilities,
      uses: read.uses,
      conditions: read.conditions,
      unread: sayAnotherMediumStatesThem({source: input.source, setAside: read.setAside}),
      containerQueries: CONTAINER_QUERY.test(input.css),
    }
  } catch (cause) {
    return {...NO_HARVEST, unread: [{source: input.source, reason: sayItWasUnparsed(cause)}]}
  }
}

export const joinHarvests = (harvests: readonly CssHarvest[]): CssHarvest => ({
  declared: harvests.flatMap((harvest) => harvest.declared),
  utilities: harvests.flatMap((harvest) => harvest.utilities),
  uses: harvests.flatMap((harvest) => harvest.uses),
  conditions: harvests.flatMap((harvest) => harvest.conditions),
  unread: harvests.flatMap((harvest) => harvest.unread),
  containerQueries: harvests.some((harvest) => harvest.containerQueries),
})

export const isEmptyHarvest = (harvest: CssHarvest): boolean =>
  harvest.declared.length === NOTHING && harvest.utilities.length === NOTHING && !harvest.containerQueries

const rolesByName = (uses: readonly Use[]): ReadonlyMap<string, readonly TokenRole[]> => {
  const held = new Map<string, Set<TokenRole>>()
  for (const use of uses) {
    const roles = held.get(use.name) ?? new Set<TokenRole>()
    for (const role of readRoles(use.property)) roles.add(role)
    held.set(use.name, roles)
  }
  return new Map([...held].map(([name, roles]) => [name, [...roles]]))
}

const firstByKey = <Entry>(entries: readonly Entry[], keyed: (entry: Entry) => string): readonly Entry[] => {
  const held = new Map<string, Entry>()
  for (const entry of entries) {
    const key = keyed(entry)
    if (!held.has(key)) held.set(key, entry)
  }
  return [...held.values()]
}

const FULL_PERCENT = 100

export const readUtilityColour = (value: string, tokens: readonly TokenEntry[]) => {
  const mix = TRANSPARENT_MIX.exec(value)
  const base = mix?.[1] ?? value
  const percent = mix === null ? FULL_PERCENT : Number(mix[2])
  if (percent <= NOTHING || percent > FULL_PERCENT) return null
  const name = VAR_ONLY.exec(base)?.[1]
  const literal = name === undefined ? base : tokens.find((token) => token.name === name)?.value
  if (literal === undefined) return null
  const lab = readLab(literal)
  const alpha = statedAlpha(literal)
  return lab === null || alpha === null ? null : {lab, alpha: alpha * (percent / FULL_PERCENT)}
}

const pixelsOfCalculation = (value: string, pixelsOfToken: ReadonlyMap<string, number>): number | null => {
  const scaled = SCALED_VAR.exec(value)
  if (scaled !== null) {
    const [, name = '', multiple] = scaled
    const pixels = pixelsOfToken.get(name)
    return pixels === undefined ? null : pixels * Number(multiple)
  }
  const offset = OFFSET_VAR.exec(value)
  if (offset === null) return null
  const [, name = '', operator, amount = ''] = offset
  const pixels = pixelsOfToken.get(name)
  const delta = readLengthPx(amount)
  if (pixels === undefined || delta === null) return null
  return operator === '+' ? pixels + delta : pixels - delta
}

const pixelsOfValue = (value: string, pixelsOfToken: ReadonlyMap<string, number>): number | null => {
  const direct = readLengthPx(value)
  if (direct !== null) return direct
  const named = VAR_ONLY.exec(value)?.[1]
  if (named !== undefined) return pixelsOfToken.get(named) ?? null
  return pixelsOfCalculation(value, pixelsOfToken)
}

const readScale = (input: {
  readonly utilities: readonly UtilityEntry[]
  readonly tokens: readonly TokenEntry[]
}): ScaleEntry | null => {
  const counted = new Map<string, number>()
  for (const utility of input.utilities) {
    const base = SCALED_VAR.exec(utility.value)?.[1]
    if (base !== undefined) counted.set(base, (counted.get(base) ?? NOTHING) + ONCE)
  }
  const ranked = [...counted].toSorted(([, left], [, right]) => right - left)
  for (const [name] of ranked) {
    const token = input.tokens.find((entry) => entry.name === name && entry.roles.includes('spacing'))
    if (token === undefined) continue
    const pixels = readLengthPx(token.value)
    if (pixels !== null && pixels > NOTHING) return {name, value: token.value, px: pixels}
  }
  return null
}

const DASH = '-'

const lengthFamily = ({name, value}: DeclaredToken): string | null => {
  if (readLengthPx(value) === null) return null
  const at = name.lastIndexOf(DASH)
  return at <= CUSTOM_PROPERTY.length ? null : name.slice(NOTHING, at)
}

const sameRoles = (left: readonly TokenRole[], right: readonly TokenRole[]): boolean =>
  left.length === right.length && left.every((role) => right.includes(role))

const MIXED_FAMILY: readonly TokenRole[] | null = null

const rolesByFamily = (input: {
  readonly declared: readonly DeclaredToken[]
  readonly used: ReadonlyMap<string, readonly TokenRole[]>
}): ReadonlyMap<string, readonly TokenRole[] | null> => {
  const held = new Map<string, readonly TokenRole[] | null>()
  for (const entry of input.declared) {
    const roles = input.used.get(entry.name) ?? []
    const family = lengthFamily(entry)
    if (roles.length === NOTHING || family === null) continue
    const before = held.get(family)
    if (before === undefined) held.set(family, roles)
    else if (before !== MIXED_FAMILY && !sameRoles(before, roles)) held.set(family, MIXED_FAMILY)
  }
  return held
}

const PAINTS: TokenRole = 'color'

const rolesOfToken = (input: {readonly value: string; readonly used: readonly TokenRole[]}): readonly TokenRole[] =>
  readLab(input.value) === null || input.used.includes(PAINTS) ? input.used : [...input.used, PAINTS]

const rolesOfDeclared = (input: {
  readonly entry: DeclaredToken
  readonly used: ReadonlyMap<string, readonly TokenRole[]>
  readonly byFamily: ReadonlyMap<string, readonly TokenRole[] | null>
}): readonly TokenRole[] => {
  const own = input.used.get(input.entry.name) ?? []
  if (own.length > NOTHING) return own
  const family = lengthFamily(input.entry)
  return family === null ? own : (input.byFamily.get(family) ?? own)
}

const lengthTokens = (entries: readonly DeclaredToken[]): ReadonlyMap<string, number> => {
  const pixelsOfToken = new Map<string, number>()
  for (const entry of entries) {
    const pixels = readLengthPx(entry.value)
    if (pixels !== null && !pixelsOfToken.has(entry.name)) pixelsOfToken.set(entry.name, pixels)
  }
  return pixelsOfToken
}

export const readDialect = (harvest: CssHarvest): Dialect => {
  const used = rolesByName(harvest.uses)
  const entries = firstByKey(harvest.declared, (entry) => `${entry.name}|${entry.condition}|${entry.scheme}`)
  const bases = lengthTokens(entries)
  const declared = entries.map((entry) => {
    const pixels = pixelsOfCalculation(entry.value, bases)
    return pixels === null ? entry : {...entry, value: `${pixels}px`}
  })
  const byFamily = rolesByFamily({declared, used})
  const tokens = declared.map(
    (entry) =>
      ({
        ...entry,
        roles: rolesOfToken({value: entry.value, used: rolesOfDeclared({entry, used, byFamily})}),
      }) satisfies TokenEntry,
  )
  const pixelsOfToken = lengthTokens(tokens)
  const utilities = firstByKey(
    harvest.utilities,
    (entry) => `${entry.className}|${entry.property}|${entry.condition}`,
  ).map(
    (entry) =>
      ({
        ...entry,
        roles: readRoles(entry.property),
        px: pixelsOfValue(entry.value, pixelsOfToken),
      }) satisfies UtilityEntry,
  )
  const authored = new Map<string, AuthoredForm>(tokens.map((token) => [token.name, `var(${token.name})`]))
  return {
    tokens,
    utilities,
    scale: readScale({utilities, tokens}),
    authored: (token) => authored.get(token) ?? null,
    containerQueries: harvest.containerQueries,
  }
}
