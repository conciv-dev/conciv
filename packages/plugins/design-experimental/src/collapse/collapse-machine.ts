import type {Edge} from '../model/edge.js'
import type {Machine} from '../model/machine.js'
import type {FomNode} from '../model/nodes.js'
import type {Hashed, Tree} from '../model/tree.js'

export type CollapseInput = Hashed & {readonly tree: Tree<FomNode>}

export type CollapseOutput = Hashed & {readonly tree: Tree<FomNode>; readonly painted: readonly Edge[]}

export type CollapseMachine = Machine<CollapseInput, CollapseOutput>
