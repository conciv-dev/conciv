import {S01ResultSchema} from '../../validate-run.js'
import type {Decision} from './bounds.js'
import type {PinPlan} from './items.js'
import {quadraticKappa, shareWithin, type Pair} from './agreement.js'
import {FIRST_CHECKED_AT_MAX, KAPPA_MIN, WITHIN_ONE_MIN} from './limits.js'
import {
  readAttribution,
  readChecked,
  readContradictions,
  readFidelity,
  vacuousVariants,
  type CReading,
  type Mode,
  type Reading,
  type Sheets,
} from './readings.js'
import type {PinDJudgement} from './rebase.js'
import type {PinSlots} from './slots.js'

export type PinResult = ReturnType<typeof S01ResultSchema.parse>
export type Raters = {ok: true; sheets: Sheets; reliability: Reliability} | {ok: false; reason: string}
export type Reliability = {kappa: number; withinOne: number; low: boolean; items: number; eWithinOne: number}
export type DRead = {ok: true; judgement: PinDJudgement} | {ok: false; reason: string}

export type PinInput = {runId: string; pinSlots: PinSlots; plan: PinPlan; raters: Raters; d: DRead}

export type PinScore = {
  pin: string
  result: PinResult
  acVerdict: Decision
  report: Record<string, unknown>
}

type Row = {id: string; value: number | null; threshold: number; pass: boolean | 'UNDECIDED'}

const LIMITS = {
  turnsPerVariant: 10,
  variantsPerPin: 6,
  sites: 12,
  firstCheckedAtMax: FIRST_CHECKED_AT_MAX,
  diffRatioMax: 0.02,
  diffViewportWidth: 1280,
  diffViewportHeight: 800,
  eVariantsRequired: 5,
}

function row(id: string, threshold: number, decision: Decision, value: number | undefined): Row {
  if (decision === 'UNDECIDED' || value === undefined) return {id, value: null, threshold, pass: 'UNDECIDED'}
  return {id, value, threshold, pass: decision === 'pass'}
}

function combineRows(rows: readonly Row[]): Decision {
  if (rows.some((entry) => entry.pass === false)) return 'fail'
  return rows.some((entry) => entry.pass === 'UNDECIDED') ? 'UNDECIDED' : 'pass'
}

function reading(id: string, threshold: number, value: Reading, held: boolean): Row {
  return row(id, threshold, held ? 'UNDECIDED' : value.decision, value.value)
}

function raterRows(plan: PinPlan, raters: Raters, held: boolean): {c: CReading | undefined; e: Reading | undefined} {
  if (held || !raters.ok || raters.reliability.low) return {c: undefined, e: undefined}
  return {c: readFidelity(plan, raters.sheets, 'mean'), e: readContradictions(plan, raters.sheets, 'mean')}
}

function sensitivity(
  plan: PinPlan,
  raters: Raters,
  primary: {c: CReading | undefined; e: Reading | undefined},
): boolean {
  if (!raters.ok || primary.c === undefined || primary.e === undefined) return false
  const cVerdict = (value: CReading): string => `${value.mean.decision}|${value.share.decision}`
  const modes: Mode[] = ['min', 'max']
  return modes.some((mode) => {
    const c = readFidelity(plan, raters.sheets, mode)
    const e = readContradictions(plan, raters.sheets, mode)
    return cVerdict(c) !== cVerdict(primary.c ?? c) || e.decision !== primary.e?.decision
  })
}

export function measureReliability(pairs: readonly Pair[], ePairs: readonly Pair[]): Reliability {
  const kappa = quadraticKappa(pairs)
  const withinOne = shareWithin(pairs, 1)
  const low = kappa < KAPPA_MIN || withinOne * WITHIN_ONE_MIN.den < WITHIN_ONE_MIN.num
  return {kappa, withinOne, low, items: pairs.length, eWithinOne: shareWithin(ePairs, 1)}
}

function why(input: PinInput, held: boolean, ac: Decision): string[] {
  const {pinSlots, plan, raters, d} = input
  const vacuous = vacuousVariants(plan)
  const unknown = pinSlots.slots.filter((slot) => slot.state !== 'recorded').length
  return [
    ...(held ? [`variant held: ${pinSlots.held.join(', ')}`] : []),
    ...(unknown > 0 ? [`${unknown} turns read at both bounds`] : []),
    ...(raters.ok
      ? raters.reliability.low
        ? ['rater-reliability: low']
        : []
      : [`UNDECIDED: raters (${raters.reason})`]),
    ...(vacuous.length > 0 ? [`(e) UNDECIDED: vacuous (no kept turn: ${vacuous.join(', ')})`] : []),
    ...(ac === 'pass' && !d.ok ? [`(d) UNDECIDED: ${d.reason}`] : []),
  ]
}

export function scorePin(input: PinInput): PinScore {
  const {pinSlots, plan, raters, d} = input
  const held = pinSlots.held.length > 0
  const a = readAttribution(pinSlots)
  const b = readChecked(pinSlots)
  const primary = raterRows(plan, raters, held)
  const aRow = reading('a_attribution_share', 0.9, a, held)
  const bRow = reading('b_checked_within_2_share', 0.9, b, held)
  const cMean =
    primary.c === undefined
      ? row('c_fidelity_mean', 4, 'UNDECIDED', undefined)
      : reading('c_fidelity_mean', 4, primary.c.mean, false)
  const cShare =
    primary.c === undefined
      ? row('c_share_at_least_4', 0.8, 'UNDECIDED', undefined)
      : reading('c_share_at_least_4', 0.8, primary.c.share, false)
  const ac = combineRows([aRow, bRow, cMean, cShare])
  const readD = ac === 'pass' && d.ok ? d.judgement : undefined
  const dRow =
    readD === undefined
      ? row('d_variants_within_diff_share', 0.75, 'UNDECIDED', undefined)
      : row('d_variants_within_diff_share', 0.75, readD.verdict, readD.passes / readD.total)
  const eRow =
    ac === 'pass' && primary.e !== undefined
      ? reading('e_variants_with_at_most_1_contradiction', 5, primary.e, false)
      : row('e_variants_with_at_most_1_contradiction', 5, 'UNDECIDED', undefined)
  const rows = [aRow, bRow, cMean, cShare, dRow, eRow]
  const notes = [...why(input, held, ac), ...(sensitivity(plan, raters, primary) ? ['rater-sensitive'] : [])].join('; ')
  const result = S01ResultSchema.parse({
    v: 1,
    runId: input.runId,
    exit: combineRows(rows),
    ...(notes === '' ? {} : {notes}),
    spike: 'S-01',
    pin: pinSlots.pin,
    limits: LIMITS,
    predicates: rows,
  })
  return {
    pin: pinSlots.pin,
    result,
    acVerdict: ac,
    report: {
      pin: pinSlots.pin,
      turns: {
        total: pinSlots.slots.length,
        recorded: pinSlots.slots.filter((slot) => slot.state === 'recorded').length,
        infra: pinSlots.slots.filter((slot) => slot.state === 'infra').map((slot) => slot.slotId),
        missing: pinSlots.slots.filter((slot) => slot.state === 'missing').map((slot) => slot.slotId),
      },
      heldVariants: pinSlots.held,
      a: {bounds: a.bounds, decision: a.decision},
      b: {bounds: b.bounds, decision: b.decision},
      c: primary.c === undefined ? null : {mean: primary.c.mean, share: primary.c.share},
      e: primary.e ?? null,
      d: d.ok
        ? {
            passes: d.judgement.passes,
            total: d.judgement.total,
            verdict: d.judgement.verdict,
            reasons: d.judgement.reasons,
            variants: d.judgement.variants,
          }
        : {unavailable: d.reason},
    },
  }
}
