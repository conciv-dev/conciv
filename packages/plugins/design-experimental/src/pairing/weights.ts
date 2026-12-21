import type {Tolerances} from '../model/nodes.js'
import type {Candidacy} from '../services/candidates.js'
import {
  KEPT_FRAMING,
  KEPT_NEARNESS,
  measureOverlap,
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
import {address, type Sided} from './sides.js'
import {KEPT_TEXT, readsText, type TextReading, type TextStrategy} from './text.js'

export type Raw = {
  readonly geometry: number
  readonly text: number
  readonly label: number
  readonly family: number
  readonly mark: number
  readonly extent: number
}

export const TERM_NAMES: readonly (keyof Raw)[] = ['geometry', 'text', 'label', 'family', 'mark', 'extent']

const readExtentAgreement = (left: number, right: number): number => {
  const widest = Math.max(left, right)
  return widest === 0 ? AGREES : Math.min(left, right) / widest
}

const AGREES = 1

const READINGS = 2

export const readRaw = (input: {
  readonly left: Sided
  readonly right: Sided
  readonly shift: Shift
  readonly scale: number
  readonly reading: TextReading
  readonly nearness: Nearness
}): Raw => {
  const left = input.left.placement
  const right = input.right.placement
  return {
    geometry:
      (input.nearness({left: left.box, right: right.box, shift: input.shift, scale: input.scale}) +
        measureOverlap(left.box, shiftBox(right.box, input.shift))) /
      READINGS,
    text: input.reading.text(input.left, input.right),
    label: input.reading.label(input.left, input.right),
    family: left.family === right.family ? AGREES : 0,
    mark: left.marked && right.marked ? AGREES : 0,
    extent: readExtentAgreement(input.left.extent, input.right.extent),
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
  }
}

const addRaw = (totals: Raw, next: Raw): Raw => ({
  geometry: totals.geometry + next.geometry,
  text: totals.text + next.text,
  label: totals.label + next.label,
  family: totals.family + next.family,
  mark: totals.mark + next.mark,
  extent: totals.extent + next.extent,
})

const ZERO_RAW: Raw = {geometry: 0, text: 0, label: 0, family: 0, mark: 0, extent: 0}

const bestRaw = (totals: Raw, next: Raw): Raw => ({
  geometry: Math.max(totals.geometry, next.geometry),
  text: Math.max(totals.text, next.text),
  label: Math.max(totals.label, next.label),
  family: Math.max(totals.family, next.family),
  mark: Math.max(totals.mark, next.mark),
  extent: Math.max(totals.extent, next.extent),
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
  readonly reading: TextReading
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
  readonly reading: TextReading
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

const readLogRatio = (agreement: number, chance: number): number => {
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
})

export type FittedText = Fitted & {readonly reading: TextReading}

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
  readonly rules: Tolerances
  readonly strategy: TextStrategy
  readonly nearness: Nearness
  readonly frame: Framing
}): FittedText => {
  const {left, right, candidacy} = input
  const rightByAddress = new Map(right.map((sided) => [address(sided.ref), sided]))
  const scale = measureSpread([...left, ...right].map((sided) => sided.placement.box))
  const deltas = left.flatMap((one) =>
    candidacy.of(one.ref).flatMap((ref) => {
      const other = rightByAddress.get(address(ref))
      return other === undefined ? [] : [readDelta({left: one.placement.box, right: other.placement.box})]
    }),
  )
  const vote = input.frame({deltas, bin: input.rules.lengthPx, from: NO_SHIFT})
  const {shift} = vote
  const reading = readsText({
    strategy: input.strategy,
    left,
    right,
    candidates: readCandidates({left, rightByAddress, candidacy}),
  })
  const {nearness} = input
  const chance = readChance({left, right, shift, scale, reading, nearness})
  const agreement = readAgreement({left, rightByAddress, candidacy, shift, scale, reading, nearness})
  return {shift, vote, scale, chance, agreement, weights: readWeights(agreement, chance), reading}
}

export const fitTerms = (input: {
  readonly left: readonly Sided[]
  readonly right: readonly Sided[]
  readonly candidacy: Candidacy
  readonly rules: Tolerances
}): Fitted => fitTermsWith({...input, strategy: KEPT_TEXT, nearness: KEPT_NEARNESS, frame: KEPT_FRAMING})
