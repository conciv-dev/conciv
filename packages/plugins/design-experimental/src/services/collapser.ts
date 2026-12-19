import {Context} from 'effect'
import type {Edge} from '../model/edge.js'
import type {FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'

export type Collapser = {
  readonly fold: (tree: Tree<FomNode>) => {readonly tree: Tree<FomNode>; readonly painted: readonly Edge[]}
}

export const Collapser = Context.Service<Collapser>('@conciv/plugin-design-experimental/services/Collapser')
