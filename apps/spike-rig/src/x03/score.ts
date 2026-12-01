import {createHash} from 'node:crypto'
import {cohenKappa} from './kappa.js'
import type {JoinedRating} from './packet.js'
import type {RecordedAmendment} from './reconcile.js'

export const PROMPT_EVENTS_MIN = 200
export const HAND_CHECKED_SHARE = 0.2
const RATED_THRESHOLD = 0.8
const REPLAY_THRESHOLD = 0.9
const KAPPA_THRESHOLD = 0.6

export type SessionReplay = {sessionId: string; headEqual: boolean; specEqual: boolean; handChecked: boolean | null}

export type Predicate = {
  id: 'rated_at_least_4_by_both_share' | 'replay_equal_share' | 'rater_kappa'
  value: number | null
  threshold: number
  pass: boolean | 'UNDECIDED'
}

export type StageAInputs = {
  amendments: readonly RecordedAmendment[]
  ratings: readonly JoinedRating[] | null
  replays: readonly SessionReplay[]
}

export type StageAScore = {
  predicates: [Predicate, Predicate, Predicate]
  exit: 'pass' | 'fail' | 'UNDECIDED'
  notes: string
}

function decide(id: Predicate['id'], threshold: number, value: number | null, powered: boolean): Predicate {
  if (value === null || !powered) return {id, value: null, threshold, pass: 'UNDECIDED'}
  return {id, value, threshold, pass: value >= threshold}
}

function ratedShare(amendments: readonly RecordedAmendment[], ratings: readonly JoinedRating[]): number {
  const total = amendments.filter((entry) => entry.run === 1).length
  const both = ratings.filter((rating) => rating.first >= 4 && rating.second >= 4).length
  return total === 0 ? 0 : both / total
}

function replayEqualShare(replays: readonly SessionReplay[]): number | null {
  if (replays.length === 0) return null
  const equal = replays.filter((replay) => replay.handChecked ?? replay.specEqual).length
  return equal / replays.length
}

export function pickHandChecked(sessionIds: readonly string[], seed: string): string[] {
  const count = Math.ceil(sessionIds.length * HAND_CHECKED_SHARE)
  const keyed = sessionIds.map((id) => ({id, key: createHash('sha256').update(`${seed}:${id}`).digest('hex')}))
  return keyed
    .toSorted((left, right) => left.key.localeCompare(right.key))
    .slice(0, count)
    .map((entry) => entry.id)
    .toSorted()
}

function decideExit(predicates: readonly Predicate[]): 'pass' | 'fail' | 'UNDECIDED' {
  const passes = predicates.map((entry) => entry.pass)
  if (passes.includes(false)) return 'fail'
  return passes.includes('UNDECIDED') ? 'UNDECIDED' : 'pass'
}

function describeInputs(inputs: StageAInputs, powered: boolean, partial: (number | null)[]): string {
  const run1 = inputs.amendments.filter((entry) => entry.run === 1)
  const invalid = run1.filter((entry) => entry.proposal === null).length
  const lines = [
    `amendments ${run1.length} (unparseable proposals ${invalid}), sessions replayed ${inputs.replays.length}.`,
    `ratings ${inputs.ratings === null ? 'missing' : `${inputs.ratings.length} items`}.`,
  ]
  if (!powered) {
    lines.push(
      `Fewer than ${PROMPT_EVENTS_MIN} amendments, so every predicate is UNDECIDED. Non-binding values: ${JSON.stringify(partial)}.`,
    )
  }
  return lines.join(' ')
}

export function scoreStageA(inputs: StageAInputs): StageAScore {
  const run1 = inputs.amendments.filter((entry) => entry.run === 1)
  const powered = run1.length >= PROMPT_EVENTS_MIN
  const shared = inputs.ratings === null ? null : ratedShare(inputs.amendments, inputs.ratings)
  const replay = replayEqualShare(inputs.replays)
  const kappa =
    inputs.ratings === null
      ? null
      : cohenKappa(
          inputs.ratings.map((rating) => rating.first),
          inputs.ratings.map((rating) => rating.second),
        ).kappa
  const predicates: [Predicate, Predicate, Predicate] = [
    decide('rated_at_least_4_by_both_share', RATED_THRESHOLD, shared, powered),
    decide('replay_equal_share', REPLAY_THRESHOLD, replay, powered),
    decide('rater_kappa', KAPPA_THRESHOLD, kappa, powered),
  ]
  return {predicates, exit: decideExit(predicates), notes: describeInputs(inputs, powered, [shared, replay, kappa])}
}
