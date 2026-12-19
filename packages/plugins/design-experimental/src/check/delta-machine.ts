import type {Escape} from '../hints/escape.js'
import type {Fill, Flow} from '../hints/flow.js'
import type {Hint} from '../hints/hint.js'
import type {Delta} from '../model/check.js'
import type {Edge} from '../model/edge.js'
import type {Machine} from '../model/machine.js'
import type {CssomNode, Measured} from '../model/nodes.js'
import type {Hashed} from '../model/tree.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import type {Region} from '../tools/schemas.js'

export type DeltaInput = Hashed & {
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

const NOTHING = 0

const BOTH_EDGES = 2

const AXES = 3

const SHARES = 6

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

const SIZES: readonly string[] = ['flex', 'flex-grow', 'flex-basis', 'width', 'inline-size']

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

const judgeFlow = (hint: Flow, style: CssomNode): Outcome => {
  if (!declares(style, FLOWS)) return ABSENT
  const axis = readAxis(style.properties)
  if (axis === null) return ABSENT
  return {verdict: axis === hint.axis ? 'honoured' : 'violated', observed: axis, alternatives: AXES}
}

const judgeFill = (hint: Fill, style: CssomNode): Outcome => {
  if (!declares(style, SIZES)) return ABSENT
  const grows = Number.parseFloat(style.properties['flex-grow'] ?? '') > NOTHING
  const observed = grows ? 'remaining' : 'content'
  return {verdict: observed === hint.share ? 'honoured' : 'violated', observed, alternatives: SHARES}
}

const judgeEscape = (hint: Escape, style: CssomNode, extent: number): Outcome => {
  if (!declares(style, FAMILY[hint.property] ?? [hint.property])) return ABSENT
  const px = readPixels(style.properties[hint.property])
  if (px === null) return ABSENT
  const bands = Math.max(ONE, Math.round(extent / (BOTH_EDGES * lengthPx)))
  return {
    verdict: Math.abs(px - hint.px) <= lengthPx ? 'honoured' : 'violated',
    observed: `${px}px`,
    alternatives: bands,
  }
}

const judge = (input: {readonly hint: Hint; readonly target: string; readonly measured: Measured}): Outcome | null => {
  const style = input.measured.cssom.byKey[input.target]
  const box = input.measured.dom.byKey[input.target]?.box
  if (style === undefined || box === undefined) return null
  const {hint} = input
  if (hint.kind === 'flow') return judgeFlow(hint, style)
  if (hint.kind === 'fill') return judgeFill(hint, style)
  if (hint.kind === 'escape') return judgeEscape(hint, style, Math.max(box.w, box.h))
  return ABSENT
}

const worst = (outcomes: readonly Outcome[]): Outcome => {
  const [first, ...rest] = outcomes
  if (first === undefined) return ABSENT
  return rest.reduce((held, one) => (RANK[one.verdict] > RANK[held.verdict] ? one : held), first)
}

export const deltaMachine: DeltaMachine = (input, previous) => {
  if (previous !== null && previous.hash === input.hash) return previous
  const pairs = new Map(
    input.pairs.filter((edge) => edge.kind === 'fom-dom').map((edge): [string, Edge] => [edge.right.key, edge]),
  )
  const deltas = input.hints.flatMap((hint): readonly Delta[] => {
    if (!('target' in hint)) return NO_DELTAS
    const target = hint.target.key
    const pair = pairs.get(target)
    if (pair === undefined) return NO_DELTAS
    const judged = input.observed.flatMap((measured) => {
      const outcome = judge({hint, target, measured})
      return outcome === null ? [] : [outcome]
    })
    const outcome = worst(judged)
    const expectedByChance = ONE / outcome.alternatives
    const undistinguished = expectedByChance >= reportWhenExpectedByChanceBelow
    return [
      {
        pair,
        hint,
        honoured: undistinguished ? 'advisory' : outcome.verdict,
        observed: outcome.observed,
        commonRegion: input.region,
        expectedByChance,
      },
    ]
  })
  return {hash: input.hash, deltas}
}
