import {Context, type Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {Edge, Score} from '../model/edge.js'
import type {Mapping} from '../model/mapping.js'
import type {AnyNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import type {Scorer} from './scorer.js'

export type Propped = {readonly edge: Edge; readonly cold: Score; readonly held: number}

export type Drifted = {readonly rescored: number; readonly propped: readonly Propped[]}

export type Drift = (input: {
  readonly mapping: Mapping
  readonly left: Tree<AnyNode>
  readonly right: Tree<AnyNode>
  readonly scorer: Scorer
  readonly margin: number
}) => Effect.Effect<Drifted, DesignError>

export const Drift = Context.Service<Drift>('@conciv/plugin-design-experimental/services/Drift')
