export * as CascadeMachine from './cascade-machine.js'
import {uniq} from 'es-toolkit'
import selectorParser from 'postcss-selector-parser'
import {MEDIA_PROPERTIES} from '../tolerances.js'
import type {Declarations, RawElement, RawRule, RawSheet, SheetInfo} from './raw.js'

export type Specificity = readonly [number, number, number]

export type Entry = {
  readonly selector: string
  readonly declarations: Declarations
  readonly conditions: readonly string[]
  readonly layer: string | null
  readonly sheet: SheetInfo
}

export type Declare = {
  readonly property: string
  readonly alias: string
  readonly value: string
  readonly important: boolean
}

export type PlanEntry = {
  readonly order: number
  readonly parts: readonly number[]
  readonly conditions: readonly string[]
  readonly layer: number
  readonly declares: readonly Declare[]
}

export type Part = {readonly text: string; readonly specificity: Specificity}

export type Plan = {
  readonly parts: readonly Part[]
  readonly entries: readonly PlanEntry[]
  readonly properties: readonly {readonly property: string; readonly aliases: readonly string[]}[]
  readonly inlineLayer: number
}

export type Winner = {
  readonly value: string
  readonly important: boolean
  readonly inline: boolean
  readonly conditions: readonly string[]
}

type Candidate = Winner & {
  readonly layer: number
  readonly specificity: Specificity
  readonly order: number
  readonly confirmed: boolean
}

type Origin = {
  readonly sheet: SheetInfo
  readonly conditions: readonly string[]
  readonly layer: string | null
  readonly parent: string | null
}

const ZERO: Specificity = [0, 0, 0]
const SIZING_PROPERTIES = ['width', 'min-width', 'height', 'min-height']
const UNSET_LENGTHS = ['auto', '0', '0px', 'none', 'initial', 'unset', 'revert']
const MEDIA_PREFIX = '@media'
const PX_UNIT = 'px'
const ZERO_SPECIFICITY_PSEUDOS = [':where']
const ARGUMENT_PSEUDOS = [':is', ':not', ':has', ':matches', ':-webkit-any', ':-moz-any']
const LEGACY_PSEUDO_ELEMENTS = [':before', ':after', ':first-line', ':first-letter']
const SIDE_ALIASES = [
  ['left', 'inline-start'],
  ['right', 'inline-end'],
  ['top', 'block-start'],
  ['bottom', 'block-end'],
] as const
const SIDED_BOXES = ['padding', 'margin', 'border'] as const

export const INLINE_ENTRY = -1

export function scan(sheets: readonly RawSheet[]): {entries: Entry[]; layers: string[]} {
  const entries: Entry[] = []
  const layers: string[] = []
  const register = (name: string) => {
    if (!layers.includes(name)) layers.push(name)
  }
  const walk = (rules: readonly RawRule[], origin: Origin) => rules.forEach((rule) => visit(rule, origin))
  const visit = (rule: RawRule, origin: Origin): void => {
    switch (rule.kind) {
      case 'style': {
        const selector = origin.parent === null ? rule.selector : nest(origin.parent, rule.selector)
        entries.push({
          selector,
          declarations: rule.declarations,
          conditions: origin.conditions,
          layer: origin.layer,
          sheet: origin.sheet,
        })
        return walk(rule.rules, {...origin, parent: selector})
      }
      case 'media':
      case 'supports':
        if (!rule.matches) return
        return walk(rule.rules, {...origin, conditions: [...origin.conditions, `@${rule.kind} ${rule.condition}`]})
      case 'container':
        return
      case 'layer': {
        const layer = layerName(origin.layer, rule.name)
        register(layer)
        return walk(rule.rules, {...origin, layer})
      }
      case 'layers':
        return rule.names.forEach((name) => register(layerName(origin.layer, name)))
      case 'import': {
        if (rule.rules === null || !rule.matches) return
        const layer = rule.layer === null ? origin.layer : layerName(origin.layer, rule.layer)
        if (layer !== null) register(layer)
        return walk(rule.rules, {...origin, layer})
      }
      case 'nested':
        if (origin.parent === null) return
        entries.push({
          selector: origin.parent,
          declarations: rule.declarations,
          conditions: origin.conditions,
          layer: origin.layer,
          sheet: origin.sheet,
        })
    }
  }
  sheets.forEach((sheet) => walk(sheet.rules, {sheet: sheet.sheet, conditions: [], layer: null, parent: null}))
  return {entries, layers}
}

function nest(parent: string, child: string): string {
  return selectorParts(child)
    .map((part) => (part.includes('&') ? part.split('&').join(`:is(${parent})`) : `:is(${parent}) ${part}`))
    .join(', ')
}

function layerName(above: string | null, name: string): string {
  return above === null ? name : `${above}.${name}`
}

export function propertyAliases(property: string): string[] {
  const swapped = SIDE_ALIASES.flatMap(([physical, logical]) => [
    swapSide(property, physical, logical),
    swapSide(property, logical, physical),
  ])
  return [property, ...swapped.filter((alias) => alias !== null)]
}

function swapSide(property: string, from: string, to: string): string | null {
  if (property === from) return `inset-${to}`
  if (property === `inset-${from}`) return to
  const box = SIDED_BOXES.find((name) => property === `${name}-${from}` || property.startsWith(`${name}-${from}-`))
  if (box === undefined) return null
  return `${box}-${to}${property.slice(`${box}-${from}`.length)}`
}

export function declared(declarations: Declarations, aliases: readonly string[]): Declare | null {
  const alias = aliases.find((name) => (declarations[name]?.value ?? '') !== '')
  const found = alias === undefined ? undefined : declarations[alias]
  if (alias === undefined || found === undefined) return null
  return {property: aliases[0] ?? alias, alias, value: found.value, important: found.important}
}

export function plan(input: {entries: readonly Entry[]; layers: readonly string[]}): Plan {
  const properties = uniq([...SIZING_PROPERTIES, ...Object.values(MEDIA_PROPERTIES)]).map((property) => ({
    property,
    aliases: propertyAliases(property),
  }))
  const texts: string[] = []
  const partIndex = (text: string) => {
    const at = texts.indexOf(text)
    if (at >= 0) return at
    texts.push(text)
    return texts.length - 1
  }
  const entries = input.entries.flatMap((entry, order): PlanEntry[] => {
    const declares = properties.flatMap(({aliases}) => declared(entry.declarations, aliases) ?? [])
    if (declares.length === 0) return []
    return [
      {
        order,
        parts: selectorParts(entry.selector).map(partIndex),
        conditions: entry.conditions,
        layer: entry.layer === null ? input.layers.length : input.layers.indexOf(entry.layer),
        declares,
      },
    ]
  })
  return {
    parts: texts.map((text) => ({text, specificity: specificity(text)})),
    entries,
    properties,
    inlineLayer: input.layers.length,
  }
}

export function selectorParts(selector: string): string[] {
  const parsed = parseSelector(selector)
  if (parsed === null) return selector.split(',').map((part) => part.trim())
  return parsed.nodes.map((node) => node.toString().trim()).filter((part) => part !== '')
}

export function specificity(part: string): Specificity {
  const parsed = parseSelector(part)
  if (parsed === null) return ZERO
  return parsed.nodes.map(selectorSpecificity).reduce(highest, ZERO)
}

function parseSelector(selector: string): selectorParser.Root | null {
  try {
    return selectorParser().astSync(selector)
  } catch {
    return null
  }
}

function selectorSpecificity(node: selectorParser.Node): Specificity {
  if (selectorParser.isPseudo(node)) return pseudoSpecificity(node)
  if (selectorParser.isContainer(node))
    return node.nodes.map(selectorSpecificity).reduce((sum, next) => add(sum, next), ZERO)
  if (selectorParser.isIdentifier(node)) return [1, 0, 0]
  if (selectorParser.isClassName(node) || selectorParser.isAttribute(node)) return [0, 1, 0]
  if (selectorParser.isTag(node)) return [0, 0, 1]
  return ZERO
}

function pseudoSpecificity(node: selectorParser.Pseudo): Specificity {
  const name = node.value.toLowerCase()
  if (ZERO_SPECIFICITY_PSEUDOS.includes(name)) return ZERO
  if (ARGUMENT_PSEUDOS.includes(name)) return node.nodes.map(selectorSpecificity).reduce(highest, ZERO)
  if (name.startsWith('::') || LEGACY_PSEUDO_ELEMENTS.includes(name)) return [0, 0, 1]
  return [0, 1, 0]
}

function add(a: Specificity, b: Specificity): Specificity {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

function compareSpecificity(a: Specificity, b: Specificity): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

function highest(a: Specificity, b: Specificity): Specificity {
  return compareSpecificity(b, a) > 0 ? b : a
}

function bestPart(planned: Plan, entry: PlanEntry, matched: readonly number[]): Part | null {
  return entry.parts
    .filter((index) => matched.includes(index))
    .flatMap((index) => planned.parts[index] ?? [])
    .reduce<Part | null>(
      (top, next) => (top === null || compareSpecificity(next.specificity, top.specificity) > 0 ? next : top),
      null,
    )
}

function outranks(a: Candidate, b: Candidate): boolean {
  if (a.important !== b.important) return a.important
  if (a.inline !== b.inline) return a.inline
  if (a.layer !== b.layer) return a.important ? a.layer < b.layer : a.layer > b.layer
  const bySpecificity = compareSpecificity(a.specificity, b.specificity)
  if (bySpecificity !== 0) return bySpecificity > 0
  return a.order > b.order
}

function isConfirmed(element: RawElement, entry: number, property: string): boolean {
  return element.confirmed.some((each) => each.entry === entry && each.property === property && each.confirmed)
}

function candidates(planned: Plan, element: RawElement, property: string): Candidate[] {
  const aliases = planned.properties.find((each) => each.property === property)?.aliases ?? [property]
  const ruled = planned.entries.flatMap((entry): Candidate[] => {
    const declare = entry.declares.find((each) => each.property === property)
    const part = declare === undefined ? null : bestPart(planned, entry, element.matched)
    if (declare === undefined || part === null) return []
    return [
      {
        value: declare.value,
        important: declare.important,
        inline: false,
        conditions: entry.conditions,
        layer: entry.layer,
        specificity: part.specificity,
        order: entry.order,
        confirmed: isConfirmed(element, entry.order, property),
      },
    ]
  })
  const inline = declared(element.inline, aliases)
  if (inline === null) return ruled
  return [
    ...ruled,
    {
      value: inline.value,
      important: inline.important,
      inline: true,
      conditions: [],
      layer: planned.inlineLayer,
      specificity: ZERO,
      order: Number.MAX_SAFE_INTEGER,
      confirmed: isConfirmed(element, INLINE_ENTRY, property),
    },
  ]
}

function best(planned: Plan, element: RawElement, property: string): Candidate | null {
  return candidates(planned, element, property).reduce<Candidate | null>(
    (top, next) => (top === null || outranks(next, top) ? next : top),
    null,
  )
}

export function winner(planned: Plan, element: RawElement, property: string): Winner | null {
  const top = best(planned, element, property)
  return top === null || !top.confirmed ? null : top
}

function authored(planned: Plan, element: RawElement, property: string): boolean {
  const top = best(planned, element, property)
  return top !== null && !UNSET_LENGTHS.includes(top.value.trim())
}

export function pxLength(value: string): boolean {
  const trimmed = value.trim()
  return (
    trimmed.endsWith(PX_UNIT) &&
    trimmed.length > PX_UNIT.length &&
    Number.isFinite(Number(trimmed.slice(0, -PX_UNIT.length)))
  )
}

export function sizing(planned: Plan, element: RawElement, property: 'width' | 'height'): 'fixed' | 'set' | 'auto' {
  const won = winner(planned, element, property)
  if (won !== null && pxLength(won.value)) return 'fixed'
  return [property, `min-${property}`].some((each) => authored(planned, element, each)) ? 'set' : 'auto'
}

export function media(planned: Plan, element: RawElement): Record<string, string> {
  const conditioned = planned.entries.filter(
    (entry) => entry.conditions.some(isMedia) && bestPart(planned, entry, element.matched) !== null,
  )
  if (conditioned.length === 0) return {}
  return Object.fromEntries(
    uniq(Object.values(MEDIA_PROPERTIES))
      .filter((property) => conditioned.some((entry) => entry.declares.some((each) => each.property === property)))
      .flatMap((property): [string, string][] => {
        const won = winner(planned, element, property)
        const conditions = won === null ? [] : won.conditions.filter(isMedia)
        return conditions.length === 0 ? [] : [[property, conditions.join(' and ')]]
      }),
  )
}

function isMedia(condition: string): boolean {
  return condition.startsWith(MEDIA_PREFIX)
}

export type VarCall = {
  readonly before: string
  readonly name: string
  readonly fallback: string
  readonly after: string
}

export function varCall(value: string): VarCall | null {
  const start = value.indexOf('var(')
  if (start === -1) return null
  const close = value.indexOf(')', start)
  if (close === -1) return null
  const [name = '', ...fallback] = value.slice(start + 4, close).split(',')
  return {
    before: value.slice(0, start),
    name: name.trim(),
    fallback: fallback.join(',').trim(),
    after: value.slice(close + 1),
  }
}
