import {decide, exact, meetsMean, meetsShare, sumBounds, type Bounds, type Decision} from './bounds.js'
import type {CPlan, EPlan, PinPlan} from './items.js'
import {
  A_B_SHARE,
  C_MEAN_MIN,
  C_PASS_SCORE,
  C_SCORE_MAX,
  C_SCORE_MIN,
  C_SHARE,
  E_PAIRS_MAX,
  E_VARIANTS_REQUIRED,
  RATERS,
} from './limits.js'
import type {Rating, Sheet} from './sheets.js'
import type {PinSlots} from './slots.js'
import {passesAttribution, passesChecked} from './summary-check.js'
import type {TurnRecord} from '../turn-log.js'

export type Mode = 'mean' | 'min' | 'max'
export type Reading = {decision: Decision; bounds: Bounds; total: number; value: number | undefined}
export type Sheets = Record<(typeof RATERS)[number], Sheet>

function turnBounds(pass: (turn: TurnRecord) => boolean, slot: PinSlots['slots'][number]): Bounds {
  if (slot.turn === undefined) return {lower: 0, upper: 1}
  return exact(pass(slot.turn) ? 1 : 0)
}

function readShare(pinSlots: PinSlots, pass: (turn: TurnRecord) => boolean): Reading {
  const total = pinSlots.slots.length
  const bounds = sumBounds(pinSlots.slots.map((slot) => turnBounds(pass, slot)))
  const decision = decide(bounds, meetsShare(total, A_B_SHARE))
  return {decision, bounds, total, value: decision === 'fail' ? bounds.upper / total : bounds.lower / total}
}

export const readAttribution = (pinSlots: PinSlots): Reading => readShare(pinSlots, passesAttribution)
export const readChecked = (pinSlots: PinSlots): Reading => readShare(pinSlots, passesChecked)

function twice(rating: Rating, other: Rating, mode: Mode): number {
  if (mode === 'min') return 2 * Math.min(rating.score, other.score)
  return mode === 'max' ? 2 * Math.max(rating.score, other.score) : rating.score + other.score
}

function pairFor(sheets: Sheets, itemId: string): [Rating, Rating] | undefined {
  const first = sheets.R1.get(itemId)
  const second = sheets.R2.get(itemId)
  return first === undefined || second === undefined ? undefined : [first, second]
}

function turnTwice(entry: CPlan, sheets: Sheets, mode: Mode): Bounds {
  if (entry.kind === 'empty') return exact(2 * C_SCORE_MIN)
  const pair = entry.kind === 'rated' ? pairFor(sheets, entry.itemId) : undefined
  if (pair === undefined) return {lower: 2 * C_SCORE_MIN, upper: 2 * C_SCORE_MAX}
  return exact(twice(pair[0], pair[1], mode))
}

export type CReading = {mean: Reading; share: Reading}

export function readFidelity(plan: PinPlan, sheets: Sheets, mode: Mode): CReading {
  const total = plan.c.length
  const sums = plan.c.map((entry) => turnTwice(entry, sheets, mode))
  const twiceSum = sumBounds(sums)
  const high = sumBounds(
    sums.map((bounds) => ({
      lower: bounds.lower >= 2 * C_PASS_SCORE ? 1 : 0,
      upper: bounds.upper >= 2 * C_PASS_SCORE ? 1 : 0,
    })),
  )
  const mean: Reading = {
    decision: decide(twiceSum, meetsMean(total, C_MEAN_MIN)),
    bounds: twiceSum,
    total,
    value: twiceSum.lower / (2 * total),
  }
  const share: Reading = {
    decision: decide(high, meetsShare(total, C_SHARE)),
    bounds: high,
    total,
    value: high.lower / total,
  }
  return {
    mean: {...mean, value: mean.decision === 'fail' ? twiceSum.upper / (2 * total) : mean.value},
    share: {...share, value: share.decision === 'fail' ? high.upper / total : share.value},
  }
}

function variantPasses(entry: EPlan, sheets: Sheets, mode: Mode): Bounds {
  const pair = entry.kind === 'rated' ? pairFor(sheets, entry.itemId) : undefined
  if (pair === undefined) return {lower: 0, upper: 1}
  return exact(twice(pair[0], pair[1], mode) <= 2 * E_PAIRS_MAX ? 1 : 0)
}

export function vacuousVariants(plan: PinPlan): string[] {
  return plan.e.flatMap((entry) => (entry.kind === 'unknown' && entry.reason === 'vacuous' ? [entry.variantId] : []))
}

export function readContradictions(plan: PinPlan, sheets: Sheets, mode: Mode): Reading {
  const bounds = sumBounds(plan.e.map((entry) => variantPasses(entry, sheets, mode)))
  const decision =
    vacuousVariants(plan).length > 0 ? 'UNDECIDED' : decide(bounds, (count) => count >= E_VARIANTS_REQUIRED)
  return {decision, bounds, total: plan.e.length, value: decision === 'fail' ? bounds.upper : bounds.lower}
}
