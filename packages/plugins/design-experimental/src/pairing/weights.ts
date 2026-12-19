import type {Tolerances} from '../model/nodes.js'
import type {Candidacy} from '../services/candidates.js'
import {fitShift, measureNearness, measureOverlap, measureSpread, readDelta, type Shift} from './geometry.js'
import {address, type Sided} from './sides.js'
import {measureDice} from './text.js'

export type Raw = {
  readonly nearness: number
  readonly overlap: number
  readonly text: number
  readonly label: number
  readonly family: number
  readonly mark: number
  readonly extent: number
}

export const TERM_NAMES: readonly (keyof Raw)[] = ['nearness', 'overlap', 'text', 'label', 'family', 'mark', 'extent']

const readExtentAgreement = (left: number, right: number): number => {
  const widest = Math.max(left, right)
  return widest === 0 ? AGREES : Math.min(left, right) / widest
}

const AGREES = 1

export const readRaw = (input: {
  readonly left: Sided
  readonly right: Sided
  readonly shift: Shift
  readonly scale: number
}): Raw => {
  const left = input.left.placement
  const right = input.right.placement
  return {
    nearness: measureNearness({left: left.box, right: right.box, shift: input.shift, scale: input.scale}),
    overlap: measureOverlap(left.box, right.box),
    text: measureDice(input.left.words, input.right.words),
    label: measureDice(input.left.named, input.right.words),
    family: left.family === right.family ? AGREES : 0,
    mark: left.marked && right.marked ? AGREES : 0,
    extent: readExtentAgreement(input.left.extent, input.right.extent),
  }
}

const SPIN = 127.1

const SKEW = 43_758.5453

const readNoise = (index: number): number => {
  const mixed = Math.sin((index + 1) * SPIN) * SKEW
  return mixed - Math.floor(mixed)
}

const SAMPLES = 4000

const PAIR = 2

const meanRaw = (totals: Raw, count: number): Raw => {
  const divide = (value: number) => (count === 0 ? 0 : value / count)
  return {
    nearness: divide(totals.nearness),
    overlap: divide(totals.overlap),
    text: divide(totals.text),
    label: divide(totals.label),
    family: divide(totals.family),
    mark: divide(totals.mark),
    extent: divide(totals.extent),
  }
}

const addRaw = (totals: Raw, next: Raw): Raw => ({
  nearness: totals.nearness + next.nearness,
  overlap: totals.overlap + next.overlap,
  text: totals.text + next.text,
  label: totals.label + next.label,
  family: totals.family + next.family,
  mark: totals.mark + next.mark,
  extent: totals.extent + next.extent,
})

const ZERO_RAW: Raw = {nearness: 0, overlap: 0, text: 0, label: 0, family: 0, mark: 0, extent: 0}

const bestRaw = (totals: Raw, next: Raw): Raw => ({
  nearness: Math.max(totals.nearness, next.nearness),
  overlap: Math.max(totals.overlap, next.overlap),
  text: Math.max(totals.text, next.text),
  label: Math.max(totals.label, next.label),
  family: Math.max(totals.family, next.family),
  mark: Math.max(totals.mark, next.mark),
  extent: Math.max(totals.extent, next.extent),
})

export type Fitted = {
  readonly shift: Shift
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
}): Raw => {
  const {left, right} = input
  if (left.length === 0 || right.length === 0) return ZERO_RAW
  let totals = ZERO_RAW
  for (let draw = 0; draw < SAMPLES; draw += 1) {
    const one = left[Math.floor(readNoise(draw * PAIR) * left.length)]
    const other = right[Math.floor(readNoise(draw * PAIR + 1) * right.length)]
    if (one === undefined || other === undefined) continue
    totals = addRaw(totals, readRaw({left: one, right: other, shift: input.shift, scale: input.scale}))
  }
  return meanRaw(totals, SAMPLES)
}

const readAgreement = (input: {
  readonly left: readonly Sided[]
  readonly rightByAddress: ReadonlyMap<string, Sided>
  readonly candidacy: Candidacy
  readonly shift: Shift
  readonly scale: number
}): Raw => {
  let totals = ZERO_RAW
  let counted = 0
  for (const one of input.left) {
    let best = ZERO_RAW
    let seen = false
    for (const ref of input.candidacy.of(one.ref)) {
      const other = input.rightByAddress.get(address(ref))
      if (other === undefined) continue
      best = bestRaw(best, readRaw({left: one, right: other, shift: input.shift, scale: input.scale}))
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
  nearness: readLogRatio(agreement.nearness, chance.nearness),
  overlap: readLogRatio(agreement.overlap, chance.overlap),
  text: readLogRatio(agreement.text, chance.text),
  label: readLogRatio(agreement.label, chance.label),
  family: readLogRatio(agreement.family, chance.family),
  mark: readLogRatio(agreement.mark, chance.mark),
  extent: readLogRatio(agreement.extent, chance.extent),
})

export const fitTerms = (input: {
  readonly left: readonly Sided[]
  readonly right: readonly Sided[]
  readonly candidacy: Candidacy
  readonly rules: Tolerances
}): Fitted => {
  const {left, right, candidacy} = input
  const rightByAddress = new Map(right.map((sided) => [address(sided.ref), sided]))
  const scale = measureSpread([...left, ...right].map((sided) => sided.placement.box))
  const deltas = left.flatMap((one) =>
    candidacy.of(one.ref).flatMap((ref) => {
      const other = rightByAddress.get(address(ref))
      return other === undefined ? [] : [readDelta({left: one.placement.box, right: other.placement.box})]
    }),
  )
  const shift = fitShift(deltas, input.rules.lengthPx)
  const chance = readChance({left, right, shift, scale})
  const agreement = readAgreement({left, rightByAddress, candidacy, shift, scale})
  return {shift, scale, chance, agreement, weights: readWeights(agreement, chance)}
}
