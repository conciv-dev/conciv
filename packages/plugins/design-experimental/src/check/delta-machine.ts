import type {Hint} from '../hints/hint.js'
import type {Delta} from '../model/check.js'
import type {Machine} from '../model/machine.js'
import type {Measured} from '../model/nodes.js'
import type {Hashed} from '../model/tree.js'

export type DeltaInput = Hashed & {readonly hints: readonly Hint[]; readonly observed: readonly Measured[]}

export type DeltaOutput = Hashed & {readonly deltas: readonly Delta[]}

export type DeltaMachine = Machine<DeltaInput, DeltaOutput>
