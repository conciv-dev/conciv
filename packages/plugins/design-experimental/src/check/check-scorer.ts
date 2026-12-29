import {Layer} from 'effect'
import type {Hint} from '../hints/hint.js'
import type {Delta, Scored} from '../model/check.js'
import {CheckScorer} from '../services/check-scorer.js'
import type {Departure, Verdict} from '../tools/schemas.js'

const NOTHING = 0

const VIOLATED: Delta['honoured'] = 'violated'

export const readSuspect = (hint: Hint): Departure['suspect'] =>
  hint.kind === 'escape' && hint.departure !== null ? hint.departure.suspect : 'page'

const readVerdict = (input: Scored): Verdict => {
  if (input.readings === NOTHING || input.coverage.paired.length === NOTHING) return 'not-yet'
  const departed = input.deltas.filter((delta) => delta.honoured === VIOLATED)
  if (departed.some((delta) => readSuspect(delta.hint) !== 'design')) return 'broken'
  if (departed.length > NOTHING) return 'disputed'
  if (input.coverage.missing.length > NOTHING || input.coverage.tentative.length > NOTHING) return 'unsettled'
  return 'done'
}

const coverageScorer: CheckScorer = {verdict: readVerdict}

export const checkScorerLayer = Layer.succeed(CheckScorer)(coverageScorer)
