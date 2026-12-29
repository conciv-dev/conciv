import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Dialect} from '../model/dialect.js'
import type {Edge, Score} from '../model/edge.js'
import type {AnyNode, CssomNode, Tolerances} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Seed} from '../model/seed.js'
import type {Tree} from '../model/tree.js'
import type {Candidacy} from './candidates.js'

export type Settled = {
  readonly below: (left: Ref, right: Ref) => {readonly shared: number; readonly left: number; readonly right: number}
}

export type ScoreContext = {
  readonly parent: Edge | null
  readonly settled: Settled
  readonly seeds: readonly Seed[]
  readonly claimed: ReadonlySet<string>
}

export type Scorer = (input: {readonly left: AnyNode; readonly right: AnyNode; readonly context: ScoreContext}) => Score

export type ScorerFactory = (input: {
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
  readonly styles?: Tree<CssomNode>
  readonly candidacy: Candidacy
  readonly rules: Tolerances
  readonly dialect: Dialect
  readonly explained: readonly Edge[]
}) => Effect.Effect<Scorer, DesignError>

export const ScorerFactory = Context.Service<ScorerFactory>('@conciv/plugin-design-experimental/services/ScorerFactory')
