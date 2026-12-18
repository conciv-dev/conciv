import type {Machine} from '../model/machine.js'
import type {FomNode} from '../model/nodes.js'
import type {Hashed, Tree} from '../model/tree.js'

export type WidthsInput = Hashed & {readonly tree: Tree<FomNode>; readonly queries: readonly string[]}

export type WidthsOutput = Hashed & {readonly widths: readonly number[]}

export type WidthsMachine = Machine<WidthsInput, WidthsOutput>
