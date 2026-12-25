import type {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Dialect} from '../model/dialect.js'
import type {EdgeKind} from '../model/edge.js'
import type {Band, Mapping, Revision} from '../model/mapping.js'
import type {AnyNode, Tolerances} from '../model/nodes.js'
import type {Seed} from '../model/seed.js'
import type {Answer, Deadline, Tree} from '../model/tree.js'
import type {Candidates} from './candidates.js'
import type {KindMatchers} from './matchers.js'
import type {ScorerFactory} from './scorer.js'
import type {CoverStage, Solver} from './solver.js'
import type {Stabiliser} from './stabiliser.js'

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
