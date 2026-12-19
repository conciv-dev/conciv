import type {Machine} from '../model/machine.js'
import type {FomNode} from '../model/nodes.js'
import type {Hashed, Tree} from '../model/tree.js'
import type {Pasted} from '../tools/schemas.js'

export type TreeInput = Hashed & {readonly source: Pasted}

export type TreeOutput = Hashed & {readonly tree: Tree<FomNode>}

export type TreeMachine = Machine<TreeInput, TreeOutput>
