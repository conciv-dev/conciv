import type {Ref} from '../model/ref.js'
import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Answer, Deadline} from '../model/tree.js'
import type {Ballot, Edge, Score} from '../model/edge.js'
import type {ContestedBy, RefusalPrices, RefusedWhy, Unseparated} from '../model/mapping.js'

export type Differs = (one: Ref, other: Ref) => boolean

export type CostMatrix = {
  readonly left: readonly Ref[]
  readonly right: readonly Ref[]
  readonly of: (left: Ref) => readonly Ref[]
  readonly at: (left: Ref, right: Ref) => Score | null
  readonly differs: Differs
}

export type RefusalPrice = (node: Ref) => number

export type Inverts = (pair: {readonly left: string; readonly right: string}) => string | null

export type Absorbs = (node: Ref) => Ref | null

export type Refusal = {
  readonly node: Ref
  readonly tried: readonly Ballot[]
  readonly eccentricity?: number | undefined
  readonly unseparated: Unseparated | null
  readonly contestedBy?: ContestedBy
  readonly prices?: RefusalPrices
  readonly why: RefusedWhy
}

export type Pairings = {readonly edges: readonly Edge[]; readonly refused: readonly Refusal[]}

export type Solver = (input: {
  readonly costs: CostMatrix
  readonly refuse: RefusalPrice
  readonly deadline: Deadline
}) => Effect.Effect<Answer<Pairings>, DesignError>

export type CoverStage = (input: {
  readonly solved: Pairings
  readonly costs: CostMatrix
  readonly refuse: RefusalPrice
}) => Pairings

export type Covers = {readonly completions: readonly CoverStage[]}

export const Covers = Context.Service<Covers>('@conciv/plugin-design-experimental/services/Covers')

export const Solver = Context.Service<Solver>('@conciv/plugin-design-experimental/services/Solver')
