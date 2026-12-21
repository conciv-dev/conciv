import {BACKGROUND_COLOR, TEXT_COLOR} from './color-scorer.js'
import type {Escape} from '../hints/escape.js'
import type {Flow, Gap, Pad} from '../hints/flow.js'
import {FONT_SIZE} from '../hints/hint-reader.js'
import type {Hint} from '../hints/hint.js'
import type {Delta} from '../model/check.js'
import type {Edge} from '../model/edge.js'
import {INSET_SIDES} from '../model/geometry.js'
import type {Machine} from '../model/machine.js'
import type {CssomNode, Measured} from '../model/nodes.js'
import type {Hashed} from '../model/tree.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import type {Region} from '../tools/schemas.js'
import {agreementAt, GAP_PROPERTY, padProperty, type Agreements} from './stated-tree.js'
import {TEXT_PROPERTY} from './text-scorer.js'
import type {Agreement} from '../model/stated.js'

export type DeltaInput = Hashed & {
  readonly agreements: Agreements
  readonly hints: readonly Hint[]
  readonly observed: readonly Measured[]
  readonly pairs: readonly Edge[]
  readonly region: Region
}

export type DeltaOutput = Hashed & {readonly deltas: readonly Delta[]}

export type DeltaMachine = Machine<DeltaInput, DeltaOutput>

const {lengthPx, reportWhenExpectedByChanceBelow} = MEASURED_TOLERANCES

const ONE = 1

const NO_DELTAS: readonly Delta[] = []

const NO_PAIRS: readonly Edge[] = []

const namedBy = (input: {readonly target: string; readonly design: string}): string =>
  `${input.target}\u0000${input.design}`

const BOTH_EDGES = 2

const AXES = 3

const GROUPINGS = 2

type Outcome = {readonly verdict: Delta['honoured']; readonly observed: string | null; readonly alternatives: number}

const ABSENT: Outcome = {verdict: 'advisory', observed: null, alternatives: ONE}

const RANK: Readonly<Record<Delta['honoured'], number>> = {honoured: 0, advisory: 1, violated: 2}

const FAMILY: Readonly<Record<string, readonly string[]>> = {
  'column-gap': ['gap', 'column-gap'],
  'row-gap': ['gap', 'row-gap'],
  'padding-top': ['padding', 'padding-block', 'padding-block-start', 'padding-top'],
  'padding-right': ['padding', 'padding-inline', 'padding-inline-end', 'padding-right'],
  'padding-bottom': ['padding', 'padding-block', 'padding-block-end', 'padding-bottom'],
  'padding-left': ['padding', 'padding-inline', 'padding-inline-start', 'padding-left'],
}

const FLOWS: readonly string[] = ['display', 'flex-direction', 'grid-auto-flow']

const NO_PROPERTIES: readonly string[] = []

const COLUMNS: readonly string[] = ['block', 'flow-root', 'list-item']

const PIXELS = /^(-?\d+(?:\.\d+)?)px$/u

const declares = (style: CssomNode, properties: readonly string[]): boolean =>
  style.declarations.some((declaration) => properties.includes(declaration.property))

const readPixels = (value: string | undefined): number | null => {
  const found = value === undefined ? null : PIXELS.exec(value)
  const read = found?.[1]
  return read === undefined ? null : Number.parseFloat(read)
}

const readAxis = (properties: Readonly<Record<string, string>>): Flow['axis'] | null => {
  const display = properties['display'] ?? ''
  if (display.includes('flex')) return (properties['flex-direction'] ?? 'row').startsWith('column') ? 'column' : 'row'
  return COLUMNS.includes(display) ? 'column' : null
}

const scoreFlow = (hint: Flow, style: CssomNode): Outcome => {
  if (!declares(style, FLOWS)) return ABSENT
  const axis = readAxis(style.properties)
  if (axis === null) return ABSENT
  return {verdict: axis === hint.axis ? 'honoured' : 'violated', observed: axis, alternatives: AXES}
}

const bandsAcross = (extent: number): number => Math.max(ONE, Math.round(extent / (BOTH_EDGES * lengthPx)))

const readFamilyPixels = (style: CssomNode, properties: readonly string[]): number | null =>
  properties.reduce<number | null>((held, property) => readPixels(style.properties[property]) ?? held, null)

const scoreEscape = (hint: Escape, style: CssomNode, extent: number): Outcome => {
  const family = FAMILY[hint.property] ?? [hint.property]
  if (!declares(style, family)) return ABSENT
  const px = readFamilyPixels(style, family)
  if (px === null) return ABSENT
  return {
    verdict: Math.abs(px - hint.px) <= lengthPx ? 'honoured' : 'violated',
    observed: `${px}px`,
    alternatives: bandsAcross(extent),
  }
}

const GAP_PROPERTIES: Readonly<Record<Gap['axis'], readonly string[]>> = {
  row: ['column-gap', 'gap'],
  column: ['row-gap', 'gap'],
  both: ['gap', 'row-gap', 'column-gap'],
}

const PAD_PROPERTIES: readonly string[] = ['padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left']

const TYPE_PROPERTIES: readonly string[] = [FONT_SIZE, 'font']

const PAINT_PROPERTIES: readonly string[] = [BACKGROUND_COLOR, TEXT_COLOR]

const WITHIN_OR_BEYOND_TOLERANCE = 2

const SAME_WORDS_OR_NOT = 2

const observedIn = (style: CssomNode, properties: readonly string[]): string | null =>
  properties.map((property) => style.properties[property]).find((value) => value !== undefined) ?? null

const unscored = (style: CssomNode, properties: readonly string[]): Outcome => ({
  verdict: 'advisory',
  observed: observedIn(style, properties),
  alternatives: ONE,
})

const VERDICTS: Readonly<Record<Agreement, Delta['honoured']>> = {
  agrees: 'honoured',
  differs: 'violated',
  unstated: 'advisory',
}

const grouping = (input: {
  readonly agreement: Agreement
  readonly style: CssomNode
  readonly properties: readonly string[]
}): Outcome => ({
  verdict: VERDICTS[input.agreement],
  observed: observedIn(input.style, input.properties),
  alternatives: input.agreement === 'unstated' ? ONE : GROUPINGS,
})

const sized = (input: {
  readonly agreement: Agreement
  readonly style: CssomNode
  readonly extent: number
}): Outcome => ({
  verdict: VERDICTS[input.agreement],
  observed: observedIn(input.style, TYPE_PROPERTIES),
  alternatives: input.agreement === 'unstated' ? ONE : bandsAcross(input.extent),
})

const painted = (input: {
  readonly agreements: Agreements
  readonly target: string
  readonly style: CssomNode
}): Outcome => {
  const stated = PAINT_PROPERTIES.map((property) => ({
    property,
    agreement: agreementAt({agreements: input.agreements, key: input.target, property}),
  })).find((one) => one.agreement !== 'unstated')
  if (stated === undefined) return unscored(input.style, PAINT_PROPERTIES)
  return {
    verdict: VERDICTS[stated.agreement],
    observed: input.style.properties[stated.property] ?? null,
    alternatives: WITHIN_OR_BEYOND_TOLERANCE,
  }
}

const said = (input: {readonly agreement: Agreement; readonly renders: string | null}): Outcome => ({
  verdict: VERDICTS[input.agreement],
  observed: input.renders,
  alternatives: input.agreement === 'unstated' ? ONE : SAME_WORDS_OR_NOT,
})

const AGREEMENT_RANK: Readonly<Record<Agreement, number>> = {unstated: 0, agrees: 1, differs: 2}

const worstAgreement = (held: readonly Agreement[]): Agreement =>
  held.reduce((worse, one) => (AGREEMENT_RANK[one] > AGREEMENT_RANK[worse] ? one : worse), 'unstated')

const padAgreement = (input: {
  readonly hint: Pad
  readonly agreements: Agreements
  readonly target: string
}): Agreement =>
  worstAgreement(
    INSET_SIDES.flatMap((side) =>
      input.hint[side] === null
        ? []
        : [agreementAt({agreements: input.agreements, key: input.target, property: padProperty(side)})],
    ),
  )

const score = (input: {
  readonly hint: Hint
  readonly target: string
  readonly measured: Measured
  readonly agreements: Agreements
}): Outcome | null => {
  const style = input.measured.cssom.byKey[input.target]
  const box = input.measured.dom.byKey[input.target]?.box
  if (style === undefined || box === undefined) return null
  const {hint} = input
  const extent = Math.max(box.w, box.h)
  if (hint.kind === 'flow') return scoreFlow(hint, style)
  if (hint.kind === 'escape')
    return PAINT_PROPERTIES.includes(hint.property)
      ? painted({agreements: input.agreements, target: input.target, style})
      : scoreEscape(hint, style, extent)
  if (hint.kind === 'gap')
    return grouping({
      agreement: agreementAt({agreements: input.agreements, key: input.target, property: GAP_PROPERTY}),
      style,
      properties: GAP_PROPERTIES[hint.axis],
    })
  if (hint.kind === 'pad')
    return grouping({
      agreement: padAgreement({hint, agreements: input.agreements, target: input.target}),
      style,
      properties: PAD_PROPERTIES,
    })
  if (hint.kind === 'type')
    return sized({
      agreement: agreementAt({agreements: input.agreements, key: input.target, property: FONT_SIZE}),
      style,
      extent,
    })
  if (hint.kind === 'text')
    return said({
      agreement: agreementAt({agreements: input.agreements, key: input.target, property: TEXT_PROPERTY}),
      renders: hint.renders,
    })
  if (hint.kind === 'paint') return painted({agreements: input.agreements, target: input.target, style})
  if (hint.kind === 'fill' || hint.kind === 'align') return unscored(style, NO_PROPERTIES)
  return ABSENT
}

const worst = (outcomes: readonly Outcome[]): Outcome => {
  const [first, ...rest] = outcomes
  if (first === undefined) return ABSENT
  return rest.reduce((held, one) => (RANK[one.verdict] > RANK[held.verdict] ? one : held), first)
}

export const deltaMachine: DeltaMachine = (input, previous) => {
  if (previous !== null && previous.hash === input.hash) return previous
  const pairs = new Map<string, readonly Edge[]>()
  for (const edge of input.pairs) {
    if (edge.kind !== 'fom-dom') continue
    const at = namedBy({target: edge.right.key, design: edge.left.key})
    pairs.set(at, [...(pairs.get(at) ?? []), edge])
  }
  const deltas = input.hints.flatMap((hint): readonly Delta[] => {
    if (!('target' in hint)) return NO_DELTAS
    const target = hint.target.key
    const named = pairs.get(namedBy({target, design: hint.design.key})) ?? NO_PAIRS
    if (named.length === 0) return NO_DELTAS
    const scored = input.observed.flatMap((measured) => {
      const outcome = score({hint, target, measured, agreements: input.agreements})
      return outcome === null ? [] : [outcome]
    })
    const outcome = worst(scored)
    const expectedByChance = ONE / outcome.alternatives
    const undistinguished = expectedByChance >= reportWhenExpectedByChanceBelow
    return named.map((pair): Delta => ({
      pair,
      hint,
      honoured: undistinguished ? 'advisory' : outcome.verdict,
      observed: outcome.observed,
      commonRegion: input.region,
      expectedByChance,
    }))
  })
  return {hash: input.hash, deltas}
}
