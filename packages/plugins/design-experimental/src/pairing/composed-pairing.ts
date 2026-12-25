import {Effect} from 'effect'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {ChosenStrategies} from '../services/chosen.js'
import type {NamedMatcher} from '../services/matchers.js'
import type {Pairing} from '../services/pair.js'
import {nearestCandidates} from './candidates.js'
import {blendNearness, foldFraming} from './geometry.js'
import {kindMatchers} from './pair.js'
import {GUMTREE} from './registry.js'
import {chosenScorer} from './scorer.js'
import {bandStabiliser} from './stabiliser.js'
import {
  blendedParts,
  nameComposition,
  readChosen,
  readCovers,
  readFramings,
  type Compositions,
  type Strategies,
} from './strategies.js'

export type ComposedPairing = {
  readonly pairing: Pairing
  readonly chosen: ChosenStrategies
}

const readChosenMatcher = (composed: Compositions['structure'] | Compositions['naming']): NamedMatcher => {
  const [only] = composed
  return {named: only.strategy.name, use: only.strategy.use}
}

const readTree = (strategies: Strategies): NamedMatcher | null => {
  const found = strategies.named('structure', GUMTREE)
  return found === null ? null : {named: found.name, use: found.use}
}

export const pairingFrom = (input: {
  readonly compositions: Compositions
  readonly strategies: Strategies
}): Effect.Effect<ComposedPairing, DesignError> =>
  Effect.gen(function* compose() {
    const {compositions, strategies} = input
    const [assigned] = blendedParts(compositions.assignment)
    if (assigned === undefined)
      return yield* Effect.fail(
        designErrors.COMPOSITION_REFUSED({slot: 'assignment', detail: 'it names no strategy to solve with'}),
      )
    return {
      pairing: {
        matchers: kindMatchers({
          structure: readChosenMatcher(compositions.structure),
          tree: readTree(strategies),
          naming: readChosenMatcher(compositions.naming),
        }),
        candidates: nearestCandidates,
        scorer: chosenScorer({
          text: compositions.text[0].strategy.use,
          nearness: blendNearness(blendedParts(compositions.nearness)),
          frame: foldFraming(readFramings(compositions.nearness)),
          shown: nameComposition(compositions.nearness),
        }),
        solver: assigned.use,
        covers: readCovers(compositions.assignment),
        stabiliser: bandStabiliser,
      },
      chosen: readChosen(compositions),
    }
  })
