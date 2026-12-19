import type {Hint} from '../hints/hint.js'
import type {Machine} from '../model/machine.js'
import type {Hashed, Tree} from '../model/tree.js'
import type {Attached} from '../model/view.js'
import type {Region} from '../tools/schemas.js'

export type HintInput = Hashed & {readonly projection: Tree<Attached>; readonly region: Region}

export type HintOutput = Hashed & {readonly hints: readonly Hint[]}

export type HintMachine = Machine<HintInput, HintOutput>
