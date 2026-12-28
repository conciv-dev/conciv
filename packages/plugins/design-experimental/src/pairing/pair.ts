import type {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {EdgeKind} from '../model/edge.js'
import type {Mapping} from '../model/mapping.js'
import type {Answer} from '../model/tree.js'
import type {KindMatchers, NamedMatcher, PairInput} from '../model/pairing.js'
import {joinPairing, undecided} from './joins.js'

export const CANDIDATES_KEPT = 8

export const IDENTICAL_KEYS = 'identical-keys'

export const EXACT_LABEL = 'exact-label'

export const SCORED_LABEL = 'scored-label'

export const CARRIED_SPINE = 'carried-spine'

const NO_MATCHER = 'none'

export type {PairInput}

const NO_TREE = 'no tree matcher is registered under the structure slot'

const NOT_SOLVED =
  'this kind is minted where its identity is read, not solved here: a component from the catalog, a stamped instance from the page, a canonical unit from the tree'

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
    'fom-com': nothing(NOT_SOLVED),
    'com-dom': nothing(NOT_SOLVED),
    'com-src': nothing(NOT_SOLVED),
    'dom-dom': nothing(NOT_SOLVED),
  }
  return {of: (kind) => byKind[kind]}
}

export const runPairing = (input: PairInput): Effect.Effect<Answer<Mapping>, DesignError> =>
  input.pairing.matchers.of(input.kind).use(input)
