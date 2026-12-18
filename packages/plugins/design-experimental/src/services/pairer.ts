import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Edge, EdgeKind} from '../model/edge.js'
import type {AnyNode} from '../model/nodes.js'
import type {Answer, Deadline, Tree} from '../model/tree.js'
import type {Scorer} from './scorer.js'

export type Pairer = (input: {
  readonly kind: EdgeKind
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
  readonly pins: readonly Edge[]
  readonly scorer: Scorer
  readonly deadline: Deadline
}) => Effect.Effect<Answer<readonly Edge[]>, DesignError>

export const Pairer = Context.Service<Pairer>('@conciv/plugin-design-experimental/services/Pairer')
