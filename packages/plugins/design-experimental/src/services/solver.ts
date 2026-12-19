import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Cardinality, Edge, Score} from '../model/edge.js'
import type {Ref} from '../model/ref.js'
import type {Answer, Deadline} from '../model/tree.js'

export type CostMatrix = {
  readonly left: readonly Ref[]
  readonly right: readonly Ref[]
  readonly at: (left: Ref, right: Ref) => Score | null
}

export type RefusalPrice = (node: Ref) => number

export type Solver = (input: {
  readonly costs: CostMatrix
  readonly cardinality: Cardinality
  readonly refuse: RefusalPrice
  readonly deadline: Deadline
}) => Effect.Effect<Answer<readonly Edge[]>, DesignError>

export const Solver = Context.Service<Solver>('@conciv/plugin-design-experimental/services/Solver')
