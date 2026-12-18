import type {Machine} from '../model/machine.js'
import type {FomNode} from '../model/nodes.js'
import type {Hashed, Tree} from '../model/tree.js'

export type TreeInput = Hashed & {readonly source: Tree<FomNode>}

export type TreeOutput = Hashed & {readonly tree: Tree<FomNode>}

export type TreeMachine = Machine<TreeInput, TreeOutput>
