import {Context} from 'effect'
import type {Edge} from '../model/edge.js'
import type {Dialect} from '../model/dialect.js'
import type {AnyNode, Tolerances} from '../model/nodes.js'

export type ScoreContext = {
  readonly parent: Edge | null
  readonly rules: Tolerances
  readonly dialect: Dialect
}

export type Scorer = (input: {
  readonly left: AnyNode
  readonly right: AnyNode
  readonly context: ScoreContext
}) => number

export const Scorer = Context.Service<Scorer>('@conciv/plugin-design-experimental/services/Scorer')
