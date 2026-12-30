import {Layer} from 'effect'
import type {Hint} from '../hints/hint.js'
import {BLEED_SIDE} from '../hints/flow.js'
import {readOutscored} from './outscored.js'
import type {Delta, Scored} from '../model/check.js'
import {type Edge, SOLVED_KIND} from '../model/edge.js'
import {CheckScorer} from '../services/check-scorer.js'
import type {Departure, Verdict} from '../tools/schemas.js'

const NOTHING = 0

const VIOLATED: Delta['honoured'] = 'violated'

const theDesignDisagreesWithItself = (hint: Extract<Hint, {kind: 'text'}>): boolean =>
  hint.renders !== null && hint.otherwise.includes(hint.renders)

export const readSuspect = (hint: Hint): Departure['suspect'] => {
  if (hint.kind === 'bleed') return BLEED_SIDE
  if (hint.kind === 'escape') return hint.departure?.suspect ?? 'undecided'
  if (hint.kind === 'text' && theDesignDisagreesWithItself(hint)) return 'design'
  return 'page'
}

const seatedOnAnotherElement = (paired: readonly Edge[]): boolean =>
  paired.some((edge) => edge.kind === SOLVED_KIND && readOutscored(edge) !== null)

const readVerdict = (input: Scored): Verdict => {
  if (input.readings === NOTHING || input.coverage.paired.length === NOTHING) return 'not-yet'
  const departed = input.deltas.filter((delta) => delta.honoured === VIOLATED)
  if (departed.some((delta) => readSuspect(delta.hint) !== 'design')) return 'broken'
  if (departed.length > NOTHING) return 'disputed'
  if (seatedOnAnotherElement(input.coverage.paired)) return 'unsettled'
  if (input.unrendered.length > NOTHING) return 'unsettled'
  return input.settled ? 'done' : 'unsettled'
}

const coverageScorer: CheckScorer = {verdict: readVerdict}

export const checkScorerLayer = Layer.succeed(CheckScorer)(coverageScorer)
