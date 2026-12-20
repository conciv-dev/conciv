import type {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Mapping} from '../model/mapping.js'
import type {Answer} from '../model/tree.js'
import type {PairInput} from '../services/pair.js'
import {carriedPairing, joinPairing, namePairing, undecided} from './joins.js'
import {designStrategies, GUMTREE} from './registry.js'

export const CANDIDATES_KEPT = 8

export type {PairInput}

export const runPairing = (input: PairInput): Effect.Effect<Answer<Mapping>, DesignError> => {
  const strategies = designStrategies()
  if (input.kind === 'fom-dom') return strategies.byDefault('structure').use(input)
  if (input.kind === 'fom-fom') {
    const tree = strategies.named('structure', GUMTREE)
    return tree === null ? undecided(input, 'no tree matcher is registered under the structure slot') : tree.use(input)
  }
  if (input.kind === 'dom-cssom') return joinPairing(input)
  if (input.kind === 'fom-src') return namePairing(input)
  return carriedPairing(input)
}
