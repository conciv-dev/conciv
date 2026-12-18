import type {Edge} from '../model/edge.js'
import type {Machine} from '../model/machine.js'
import type {Measured} from '../model/nodes.js'
import type {Hashed} from '../model/tree.js'

export type ElementsInput = Hashed & {readonly measured: readonly Measured[]}

export type ElementsOutput = Hashed & {readonly elements: readonly Measured[]; readonly edges: readonly Edge[]}

export type ElementsMachine = Machine<ElementsInput, ElementsOutput>
