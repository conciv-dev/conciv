import {readPageFill, readSolidComponents} from '../model/fill.js'
import type {AnyNode, CssomNode, Tolerances} from '../model/nodes.js'
import {statedAlpha, writtenColor} from '../model/paint.js'
import type {Tree} from '../model/tree.js'
import type {Candidacy} from '../services/candidates.js'
import {
  measureOverlap,
  measureSiblingOverlap,
  measureSpread,
  NO_SHIFT,
  readDelta,
  shiftBox,
  type Framing,
  type Nearness,
  type Shift,
  type Vote,
} from './geometry.js'
import {drawPairs, SAMPLES} from './noise.js'
import {scorePaint} from './paint-agreement.js'
import {readChildren} from './placement.js'
import {address, type Sided} from './sides.js'
import {readsText, type TextReading, type TextStrategy} from './text.js'

export type Raw = {
  readonly geometry: number
  readonly text: number
  readonly label: number
  readonly family: number
  readonly mark: number
  readonly extent: number
  readonly color: number
}

export const TERM_NAMES: readonly (keyof Raw)[] = ['geometry', 'text', 'label', 'family', 'mark', 'extent', 'color']

const readExtentAgreement = (left: number, right: number): number => {
  const widest = Math.max(left, right)
  return widest === 0 ? AGREES : Math.min(left, right) / widest
}

const AGREES = 1

const READINGS = 2

const CAST_NOTHING = 0

type Reading = TextReading & {readonly color: (left: Sided, right: Sided) => number}

const opaqueBackground = (style: CssomNode | undefined): string | null => {
  const background = readPageFill(style, 'flat')
  return background !== null && statedAlpha(background) === 1 ? background : null
}

const leafColor = (node: AnyNode, styles: Tree<CssomNode>): string | null => {
  if (!('text' in node) || node.text !== null || node.children.length !== 0) return null
  if ('tag' in node) return opaqueBackground(styles.byKey[node.key])
  const solid = readSolidComponents(node.fills)
  return node.fills.length === 1 && solid?.a === 1 ? writtenColor(solid) : null
}

const siblingColors = (side: readonly Sided[], styles: Tree<CssomNode> | undefined): Reading['color'] => {
  if (styles === undefined) return () => CAST_NOTHING
  const colors = new Map<AnyNode, {at: number; value: string}>()
  for (const parent of side) {
    const children = readChildren(parent.node)
    if (children.length < 2) continue
    const fills = children.map((node) => leafColor(node, styles))
    if (fills.includes(null) || new Set(fills).size !== fills.length) continue
    for (const [at, node] of children.entries()) {
      const value = fills[at]
      if (value != null) colors.set(node, {at, value})
    }
  }
  return (left, right) => {
    const design = colors.get(left.node)
    const page = colors.get(right.node)
    if (design === undefined || page === undefined || design.at !== page.at) return CAST_NOTHING
    return scorePaint({design: design.value, page: page.value, surface: 'flat', variable: null}) === 'agrees'
      ? AGREES
      : CAST_NOTHING
  }
}

export const readRaw = (input: {
  readonly left: Sided
  readonly right: Sided
  readonly shift: Shift
  readonly scale: number
  readonly reading: Reading
  readonly nearness: Nearness
}): Raw => {
  const left = input.left.placement
  const right = input.right.placement
  const near = input.nearness({left: left.box, right: right.box, shift: input.shift, scale: input.scale})
  const overlap = measureOverlap(left.box, shiftBox(right.box, input.shift))
  return {
    geometry: (near + Math.max(overlap, measureSiblingOverlap(input, input.shift))) / READINGS,
    text: input.reading.text(input.left, input.right),
    label: input.reading.label(input.left, input.right),
    family: left.family === right.family ? AGREES : 0,
    mark: left.marked && right.marked ? AGREES : 0,
    extent: readExtentAgreement(input.left.extent, input.right.extent),
    color: input.reading.color(input.left, input.right),
  }
}

const meanRaw = (totals: Raw, count: number): Raw => {
  const divide = (value: number) => (count === 0 ? 0 : value / count)
  return {
    geometry: divide(totals.geometry),
    text: divide(totals.text),
    label: divide(totals.label),
    family: divide(totals.family),
    mark: divide(totals.mark),
    extent: divide(totals.extent),
    color: divide(totals.color),
  }
}

const addRaw = (totals: Raw, next: Raw): Raw => ({
  geometry: totals.geometry + next.geometry,
  text: totals.text + next.text,
  label: totals.label + next.label,
  family: totals.family + next.family,
  mark: totals.mark + next.mark,
  extent: totals.extent + next.extent,
  color: totals.color + next.color,
})

const ZERO_RAW: Raw = {geometry: 0, text: 0, label: 0, family: 0, mark: 0, extent: 0, color: 0}

const bestRaw = (totals: Raw, next: Raw): Raw => ({
  geometry: Math.max(totals.geometry, next.geometry),
  text: Math.max(totals.text, next.text),
  label: Math.max(totals.label, next.label),
  family: Math.max(totals.family, next.family),
  mark: Math.max(totals.mark, next.mark),
  extent: Math.max(totals.extent, next.extent),
  color: Math.max(totals.color, next.color),
})

export type Fitted = {
  readonly shift: Shift
  readonly vote: Vote
  readonly scale: number
  readonly chance: Raw
  readonly agreement: Raw
  readonly weights: Raw
}

const readChance = (input: {
  readonly left: readonly Sided[]
  readonly right: readonly Sided[]
  readonly shift: Shift
  readonly scale: number
  readonly reading: Reading
  readonly nearness: Nearness
}): Raw => {
  let totals = ZERO_RAW
  for (const [one, other] of drawPairs(input.left, input.right)) {
    totals = addRaw(totals, readRaw({...input, left: one, right: other}))
  }
  return meanRaw(totals, SAMPLES)
}

const readAgreement = (input: {
  readonly left: readonly Sided[]
  readonly rightByAddress: ReadonlyMap<string, Sided>
  readonly candidacy: Candidacy
  readonly shift: Shift
  readonly scale: number
  readonly reading: Reading
  readonly nearness: Nearness
}): Raw => {
  let totals = ZERO_RAW
  let counted = 0
  for (const one of input.left) {
    let best = ZERO_RAW
    let seen = false
    for (const ref of input.candidacy.of(one.ref)) {
      const other = input.rightByAddress.get(address(ref))
      if (other === undefined) continue
      best = bestRaw(best, readRaw({...input, left: one, right: other}))
      seen = true
    }
    if (!seen) continue
    totals = addRaw(totals, best)
    counted += 1
  }
  return meanRaw(totals, counted)
}

export const readLogRatio = (agreement: number, chance: number): number => {
  const floor = 1 / SAMPLES
  return Math.max(0, Math.log(Math.max(agreement, floor) / Math.max(chance, floor)))
}

const readWeights = (agreement: Raw, chance: Raw): Raw => ({
  geometry: readLogRatio(agreement.geometry, chance.geometry),
  text: readLogRatio(agreement.text, chance.text),
  label: readLogRatio(agreement.label, chance.label),
  family: readLogRatio(agreement.family, chance.family),
  mark: readLogRatio(agreement.mark, chance.mark),
  extent: readLogRatio(agreement.extent, chance.extent),
  color: readLogRatio(agreement.color, chance.color),
})

export type FittedText = Fitted & {readonly reading: Reading}

const readCandidates = (input: {
  readonly left: readonly Sided[]
  readonly rightByAddress: ReadonlyMap<string, Sided>
  readonly candidacy: Candidacy
}) =>
  input.left.map((one) => ({
    one,
    others: input.candidacy.of(one.ref).flatMap((ref) => {
      const other = input.rightByAddress.get(address(ref))
      return other === undefined ? [] : [other]
    }),
  }))

export const fitTermsWith = (input: {
  readonly left: readonly Sided[]
  readonly right: readonly Sided[]
  readonly candidacy: Candidacy
  readonly styles?: Tree<CssomNode>
  readonly rules: Tolerances
  readonly strategy: TextStrategy
  readonly nearness: Nearness
  readonly frame: Framing
}): FittedText => {
  const {left, right, candidacy} = input
  const rightByAddress = new Map(right.map((sided) => [address(sided.ref), sided]))
  const scale = measureSpread([...left, ...right].map((sided) => sided.placement.box))
  const ballots = left.map((one) =>
    candidacy.of(one.ref).flatMap((ref) => {
      const other = rightByAddress.get(address(ref))
      return other === undefined ? [] : [readDelta({left: one.placement.box, right: other.placement.box})]
    }),
  )
  const deltas = ballots.flat()
  const voters = ballots.filter((cast) => cast.length > CAST_NOTHING).length
  const vote = input.frame({deltas, voters, bin: input.rules.lengthPx, from: NO_SHIFT})
  const {shift} = vote
  const text = readsText({
    strategy: input.strategy,
    left,
    right,
    candidates: readCandidates({left, rightByAddress, candidacy}),
  })
  const reading = {...text, color: siblingColors([...left, ...right], input.styles)}
  const {nearness} = input
  const chance = readChance({left, right, shift, scale, reading, nearness})
  const agreement = readAgreement({left, rightByAddress, candidacy, shift, scale, reading, nearness})
  return {shift, vote, scale, chance, agreement, weights: readWeights(agreement, chance), reading}
}
