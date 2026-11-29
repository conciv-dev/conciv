export * as TokenMachine from './token-machine.js'
import {formatHex8, interpolate, parse} from 'culori'
import {groupBy, uniqBy} from 'es-toolkit'
import postcss, {type ChildNode, type Rule} from 'postcss'
import type {Row} from '../model/check.js'
import type {Component, Scheme, Token} from '../model/catalog.js'

const VAR = 'var('
const COLOR_MIX = 'color-mix('
const LIGHT_DARK = 'light-dark('
const CLOSE = ')'
const PX = 'px'
const PERCENT = '%'
const WHOLE = 100
const HALF = 50
const QUOTES = ['"', "'"]
const COLOR_KINDS = ['fill', 'text color']
const LENGTH_KINDS = ['radius', 'font size', 'line height']
const FAMILY_KINDS = ['font family']
const MIX_SPACES = ['srgb', 'oklch', 'oklab', 'lab', 'lch', 'hsl'] as const
const SCHEMES: readonly Scheme[] = ['light', 'dark']
const ROOT_SELECTORS = [':root', ':host']
const CUSTOM_PROPERTY = '--'
const STYLESHEET = '.css'
const ALTERNATIVES = ' or '

type MixSpace = (typeof MIX_SPACES)[number]

export type Resolved = {readonly token: Token; readonly scheme: Scheme; readonly value: string | null}

export type TokenTable = readonly Resolved[]

function mixSpace(value: string | undefined): MixSpace | null {
  return MIX_SPACES.find((space) => space === value) ?? null
}

function applies(token: Token, scheme: Scheme): boolean {
  return token.scheme === 'any' || token.scheme === scheme
}

function inner(value: string, open: string): string[] {
  return postcss.list.comma(value.slice(open.length, -CLOSE.length))
}

type Resolving = {readonly scheme: Scheme; readonly tokens: readonly Token[]; readonly seen: readonly string[]}

function resolvedValue(value: string, context: Resolving): string | null {
  if (value.startsWith(VAR) && value.endsWith(CLOSE)) return referenced(inner(value, VAR), context)
  if (value.startsWith(COLOR_MIX) && value.endsWith(CLOSE)) return mixed(inner(value, COLOR_MIX), context)
  return value
}

function referenced(args: readonly string[], context: Resolving): string | null {
  const [name, fallback] = args
  if (name === undefined || context.seen.includes(name)) return null
  const target = context.tokens.find((token) => token.name === name && applies(token, context.scheme))
  const value = target?.value ?? fallback
  if (value === undefined) return null
  return resolvedValue(value, {...context, seen: [...context.seen, name]})
}

function percent(share: string | undefined): number | null {
  if (share === undefined || !share.endsWith(PERCENT)) return null
  return Number(share.slice(0, -PERCENT.length))
}

function mixPart(part: string, context: Resolving) {
  const [color = '', share] = postcss.list.space(part)
  const value = resolvedValue(color, context)
  const parsed = value === null ? undefined : parse(value)
  return parsed === undefined ? null : {color: parsed, share: percent(share)}
}

function secondShare(first: number | null, second: number | null): number {
  const one = first ?? (second === null ? HALF : WHOLE - second)
  const two = second ?? WHOLE - one
  return two / (one + two)
}

function mixed(args: readonly string[], context: Resolving): string | null {
  const [space = '', ...parts] = args
  const mode = mixSpace(postcss.list.space(space)[1])
  const [from, to, ...rest] = parts.map((part) => mixPart(part, context))
  if (mode === null || from === undefined || from === null || to === undefined || to === null || rest.length > 0)
    return null
  const blend = interpolate([from.color, to.color], mode === 'srgb' ? 'rgb' : mode)
  return formatHex8(blend(secondShare(from.share, to.share))) ?? null
}

export function tokenTable(tokens: readonly Token[]): TokenTable {
  return SCHEMES.flatMap((scheme) =>
    tokens
      .filter((token) => applies(token, scheme))
      .map((token) => ({token, scheme, value: resolvedValue(token.value, {scheme, tokens, seen: [token.name]})})),
  )
}

function pixels(value: string): string | null {
  if (!value.endsWith(PX)) return null
  const amount = Number(value.slice(0, -PX.length))
  return Number.isFinite(amount) ? String(amount) : null
}

function firstFamily(value: string): string | null {
  const [first] = postcss.list.comma(value)
  if (first === undefined) return null
  return QUOTES.reduce((text, quote) => text.replaceAll(quote, ''), first)
    .trim()
    .toLowerCase()
}

function normalised(kind: string, value: string): string | null {
  if (COLOR_KINDS.includes(kind)) return formatHex8(parse(value)) ?? null
  if (LENGTH_KINDS.includes(kind)) return pixels(value)
  if (FAMILY_KINDS.includes(kind)) return firstFamily(value)
  return null
}

export function kitTokensFor(table: TokenTable, input: {kind: string; value: string; scheme: Scheme}): Token[] {
  const wanted = normalised(input.kind, input.value)
  if (wanted === null) return []
  const found = table.filter(
    (entry) => entry.scheme === input.scheme && entry.value !== null && normalised(input.kind, entry.value) === wanted,
  )
  return uniqBy(
    found.map((entry) => entry.token),
    (token) => token.name,
  )
}

function schemed(value: string): Pick<Token, 'value' | 'scheme'>[] {
  if (!value.startsWith(LIGHT_DARK) || !value.endsWith(CLOSE)) return [{value, scheme: 'any'}]
  const [light, dark, ...rest] = inner(value, LIGHT_DARK)
  if (light === undefined || dark === undefined || rest.length > 0) return [{value, scheme: 'any'}]
  return [
    {value: light, scheme: 'light'},
    {value: dark, scheme: 'dark'},
  ]
}

function rootRule(node: ChildNode): node is Rule {
  return node.type === 'rule' && node.selectors.some((selector) => ROOT_SELECTORS.includes(selector))
}

export function tokensIn(file: string, css: string): Token[] {
  return postcss
    .parse(css)
    .nodes.filter(rootRule)
    .flatMap((rule) =>
      rule.nodes.flatMap((node) => {
        if (node.type !== 'decl' || !node.prop.startsWith(CUSTOM_PROPERTY)) return []
        return schemed(node.value.trim()).map((entry) => ({name: node.prop, ...entry, source: file}))
      }),
    )
}

export function stylesheetTargets(value: unknown): string[] {
  if (typeof value === 'string') return value.endsWith(STYLESHEET) ? [value] : []
  if (value === null || typeof value !== 'object') return []
  return Object.values(value).flatMap(stylesheetTargets)
}

type Drift = {readonly key: string; readonly row: Row}

function driftFor(input: {
  readonly row: Row
  readonly relation: Readonly<Record<string, Component>>
  readonly table: TokenTable
  readonly scheme: Scheme
}): Drift | null {
  const {row, relation, table, scheme} = input
  const {token, actual, expected} = row
  if (row.magnitude !== 'paint' || token === undefined || actual === undefined || expected === undefined) return null
  const component = relation[row.node]
  if (component === undefined) return null
  const kit = kitTokensFor(table, {kind: row.kind, value: actual, scheme})
    .map((kitToken) => kitToken.name)
    .join(ALTERNATIVES)
  if (kit === '') return null
  const name = component.names[0] ?? component.specifier
  return {
    key: `${component.id}\n${kit}`,
    row: {
      ...row,
      magnitude: 'token-drift',
      component: name,
      kitToken: kit,
      designToken: token,
      text: `${name} uses ${kit} (${actual}); the design wants ${token} (${expected})`,
    },
  }
}

export function classifyDrift(input: {
  readonly rows: readonly Row[]
  readonly relation: Readonly<Record<string, Component>>
  readonly table: TokenTable
  readonly scheme: Scheme
}): Row[] {
  const judged = input.rows.map((row) => ({row, drift: driftFor({...input, row})}))
  const groups = groupBy(
    judged.flatMap((entry) => (entry.drift === null ? [] : [entry.drift])),
    (drift) => drift.key,
  )
  return judged.flatMap(({row, drift}) => {
    if (drift === null) return [row]
    return groups[drift.key]?.[0] === drift ? [drift.row] : []
  })
}
