import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Ballot, Cardinality, Edge, Score} from '../model/edge.js'
import type {Ref} from '../model/ref.js'
import type {Answer, Deadline} from '../model/tree.js'

export type CostMatrix = {
  readonly left: readonly Ref[]
  readonly right: readonly Ref[]
  readonly of: (left: Ref) => readonly Ref[]
  readonly at: (left: Ref, right: Ref) => Score | null
}

export type RefusalPrice = (node: Ref) => number

export type Refusal = {readonly node: Ref; readonly tried: readonly Ballot[]}

export type Pairings = {readonly edges: readonly Edge[]; readonly refused: readonly Refusal[]}

export type Solver = (input: {
  readonly costs: CostMatrix
  readonly cardinality: Cardinality
  readonly refuse: RefusalPrice
  readonly deadline: Deadline
}) => Effect.Effect<Answer<Pairings>, DesignError>

export const Solver = Context.Service<Solver>('@conciv/plugin-design-experimental/services/Solver')
