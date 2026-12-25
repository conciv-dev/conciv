import {Layer} from 'effect'
import type {Counts, Scored} from '../model/check.js'
import {CheckScorer} from '../services/check-scorer.js'
import type {Verdict} from '../tools/schemas.js'

const NOTHING = 0

const sameCounts = (one: Counts, other: Counts) =>
  one.much === other.much && one.noticeably === other.noticeably && one.pins === other.pins && one.other === other.other

const readVerdict = (input: Scored): Verdict => {
  if (!input.compiled) return 'broken'
  if (input.readings === NOTHING || input.coverage.paired.length === NOTHING) return 'not-yet'
  if (input.deltas.some((delta) => delta.honoured === 'violated')) return 'broken'
  if (input.unrendered.length > NOTHING) return 'unsettled'
  const {previous} = input.counts
  if (previous !== null && sameCounts(input.counts.current, previous)) return 'stalled'
  return input.settled ? 'done' : 'unsettled'
}

const coverageScorer: CheckScorer = {verdict: readVerdict}

export const checkScorerLayer = Layer.succeed(CheckScorer)(coverageScorer)
