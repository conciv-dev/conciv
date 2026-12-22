import type {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {EdgeKind} from '../model/edge.js'
import type {Mapping} from '../model/mapping.js'
import type {Answer} from '../model/tree.js'
import type {KindMatchers, NamedMatcher} from '../services/matchers.js'
import type {PairInput} from '../services/pair.js'
import {carriedPairing, joinPairing, undecided} from './joins.js'

export const CANDIDATES_KEPT = 8

export const IDENTICAL_KEYS = 'identical-keys'

export const EXACT_LABEL = 'exact-label'

export const SCORED_LABEL = 'scored-label'

export const CARRIED_SPINE = 'carried-spine'

export const CARRIED_SEEDS = 'carried-seeds'

const NO_MATCHER = 'none'

export type {PairInput}

const NO_TREE = 'no tree matcher is registered under the structure slot'

const nothing = (why: string): NamedMatcher => ({named: NO_MATCHER, use: (input) => undecided(input, why)})

export const kindMatchers = (input: {
  readonly structure: NamedMatcher
  readonly tree: NamedMatcher | null
  readonly naming: NamedMatcher
}): KindMatchers => {
  const byKind: Readonly<Record<EdgeKind, NamedMatcher>> = {
    'fom-dom': input.structure,
    'fom-fom': input.tree ?? nothing(NO_TREE),
    'dom-cssom': {named: IDENTICAL_KEYS, use: joinPairing},
    'fom-src': input.naming,
    'fom-com': {named: CARRIED_SEEDS, use: carriedPairing},
    'com-dom': {named: CARRIED_SEEDS, use: carriedPairing},
    'com-src': {named: CARRIED_SEEDS, use: carriedPairing},
    'dom-dom': {named: CARRIED_SEEDS, use: carriedPairing},
  }
  return {of: (kind) => byKind[kind]}
}

export const runPairing = (input: PairInput): Effect.Effect<Answer<Mapping>, DesignError> =>
  input.pairing.matchers.of(input.kind).use(input)
