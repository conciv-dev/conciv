import {Layer} from 'effect'
import type {Scored} from '../model/check.js'
import {CheckScorer} from '../services/check-scorer.js'
import type {Verdict} from '../tools/schemas.js'

const NOTHING = 0

const readVerdict = (input: Scored): Verdict => {
  if (input.readings === NOTHING || input.coverage.paired.length === NOTHING) return 'not-yet'
  if (input.deltas.some((delta) => delta.honoured === 'violated')) return 'broken'
  if (input.unrendered.length > NOTHING) return 'unsettled'
  return input.settled ? 'done' : 'unsettled'
}

const coverageScorer: CheckScorer = {verdict: readVerdict}

export const checkScorerLayer = Layer.succeed(CheckScorer)(coverageScorer)
