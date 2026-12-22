import {Effect} from 'effect'
import {designErrors, type DesignError} from '../../../src/errors/errors.js'
import {nearestCandidates} from '../../../src/pairing/candidates.js'
import {blendNearness, foldFraming} from '../../../src/pairing/geometry.js'
import {kindMatchers} from '../../../src/pairing/pair.js'
import {GUMTREE} from '../../../src/pairing/registry.js'
import {chosenScorer} from '../../../src/pairing/scorer.js'
import {bandStabiliser} from '../../../src/pairing/stabiliser.js'
import {
  blendedParts,
  nameComposition,
  readCovers,
  readFramings,
  type Compositions,
  type Strategies,
} from '../../../src/pairing/strategies.js'
import type {Pairing} from '../../../src/services/pair.js'
import type {Solver} from '../../../src/services/solver.js'

const readSolver = (composed: Compositions['assignment']): Effect.Effect<Solver, DesignError> => {
  const [part] = blendedParts(composed)
  return part === undefined
    ? Effect.fail(designErrors.COMPOSITION_REFUSED({slot: 'assignment', detail: 'the slot holds no strategy'}))
    : Effect.succeed(part.use)
}

export const pairingFrom = (input: {
  readonly compositions: Compositions
  readonly strategies: Strategies
}): Effect.Effect<Pairing, DesignError> =>
  Effect.gen(function* wire() {
    const {compositions, strategies} = input
    const tree = strategies.named('structure', GUMTREE)
    return {
      matchers: kindMatchers({
        structure: {named: compositions.structure[0].strategy.name, use: compositions.structure[0].strategy.use},
        tree: tree === null ? null : {named: tree.name, use: tree.use},
        naming: {named: compositions.naming[0].strategy.name, use: compositions.naming[0].strategy.use},
      }),
      candidates: nearestCandidates,
      scorer: chosenScorer({
        text: compositions.text[0].strategy.use,
        nearness: blendNearness(blendedParts(compositions.nearness)),
        frame: foldFraming(readFramings(compositions.nearness)),
        shown: nameComposition(compositions.nearness),
      }),
      solver: yield* readSolver(compositions.assignment),
      covers: readCovers(compositions.assignment),
      stabiliser: bandStabiliser,
    }
  })
