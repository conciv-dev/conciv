import type {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Candidates} from '../services/candidates.js'
import type {ScorerFactory} from '../services/scorer.js'
import type {CoverStage, Solver} from '../services/solver.js'
import type {Stabiliser} from '../services/stabiliser.js'
import type {Dialect} from './dialect.js'
import type {EdgeKind} from './edge.js'
import type {Band, Mapping, Revision} from './mapping.js'
import type {AnyNode, CssomNode, Tolerances} from './nodes.js'
import type {Seed} from './seed.js'
import type {Answer, Deadline, Tree} from './tree.js'

export type NamedMatcher = {readonly named: string; readonly use: Matcher}

export type KindMatchers = {readonly of: (kind: EdgeKind) => NamedMatcher}

export type Pairing = {
  readonly matchers: KindMatchers
  readonly candidates: Candidates
  readonly scorer: ScorerFactory
  readonly solver: Solver
  readonly covers: readonly CoverStage[]
  readonly stabiliser: Stabiliser
}

export type PairInput = {
  readonly kind: EdgeKind
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
  readonly styles?: Tree<CssomNode>
  readonly seeds: readonly Seed[]
  readonly previous: Mapping | null
  readonly explained: Mapping | null
  readonly carried: Mapping | null
  readonly pairing: Pairing
  readonly deadline: Deadline
  readonly rules: Tolerances
  readonly dialect: Dialect
  readonly band: Band
  readonly keep: number
  readonly revision: Revision
}

export type Matcher = (input: PairInput) => Effect.Effect<Answer<Mapping>, DesignError>
