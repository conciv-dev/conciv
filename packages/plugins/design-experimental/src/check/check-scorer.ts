import {Layer} from 'effect'
import type {Delta, Scored} from '../model/check.js'
import {CheckScorer} from '../services/check-scorer.js'
import type {Verdict} from '../tools/schemas.js'

const NOTHING = 0

const VIOLATED: Delta['honoured'] = 'violated'

const suspectsTheDesign = (delta: Delta): boolean =>
  delta.hint.kind === 'escape' && delta.hint.departure !== null && delta.hint.departure.suspect === 'design'

const readVerdict = (input: Scored): Verdict => {
  if (input.readings === NOTHING || input.coverage.paired.length === NOTHING) return 'not-yet'
  const departed = input.deltas.filter((delta) => delta.honoured === VIOLATED)
  if (departed.some((delta) => !suspectsTheDesign(delta))) return 'broken'
  if (departed.length > NOTHING) return 'disputed'
  if (input.unrendered.length > NOTHING) return 'unsettled'
  return input.settled ? 'done' : 'unsettled'
}

const coverageScorer: CheckScorer = {verdict: readVerdict}

export const checkScorerLayer = Layer.succeed(CheckScorer)(coverageScorer)
