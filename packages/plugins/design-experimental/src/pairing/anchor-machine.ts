import type {Edge} from '../model/edge.js'
import type {Machine} from '../model/machine.js'
import type {Ref} from '../model/ref.js'
import type {Hashed} from '../model/tree.js'

export type Anchored = {readonly edge: Edge; readonly owns: readonly Ref[]}

export type AnchorInput = Hashed & {readonly edges: readonly Edge[]}

export type AnchorOutput = Hashed & {readonly anchors: readonly Anchored[]}

export type AnchorMachine = Machine<AnchorInput, AnchorOutput>
