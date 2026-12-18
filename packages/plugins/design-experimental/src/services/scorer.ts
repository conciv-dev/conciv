import {Context} from 'effect'
import type {Dialect} from '../model/dialect.js'
import type {Edge, Score} from '../model/edge.js'
import type {AnyNode, Tolerances} from '../model/nodes.js'

export type ScoreContext = {
  readonly parent: Edge | null
  readonly rules: Tolerances
  readonly dialect: Dialect
}

export type Scorer = (input: {readonly left: AnyNode; readonly right: AnyNode; readonly context: ScoreContext}) => Score

export const Scorer = Context.Service<Scorer>('@conciv/plugin-design-experimental/services/Scorer')
