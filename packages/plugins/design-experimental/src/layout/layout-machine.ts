import type {Flow} from '../hints/flow.js'
import type {Machine} from '../model/machine.js'
import type {FomNode} from '../model/nodes.js'
import type {Hashed, Tree} from '../model/tree.js'

export type LayoutInput = Hashed & {readonly tree: Tree<FomNode>}

export type LayoutOutput = Hashed & {readonly flows: readonly Flow[]}

export type LayoutMachine = Machine<LayoutInput, LayoutOutput>
