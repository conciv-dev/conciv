import type {Ref} from '../model/ref.js'
import type {Seed} from '../model/seed.js'
import type {Tree} from '../model/tree.js'
import {Context, type Effect} from 'effect'
import type {AnyNode} from '../model/nodes.js'
import type {Culled} from '../model/mapping.js'
import type {DesignError} from '../errors/errors.js'

export type Candidacy = {
  readonly of: (node: Ref) => readonly Ref[]
  readonly dropped: number
  readonly culled: readonly Culled[]
}

export type Candidates = (input: {
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
  readonly seeds: readonly Seed[]
  readonly keep: number
  readonly bin: number
}) => Effect.Effect<Candidacy, DesignError>

export const Candidates = Context.Service<Candidates>('@conciv/plugin-design-experimental/services/Candidates')
