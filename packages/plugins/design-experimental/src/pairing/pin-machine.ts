import type {Edge, Moved} from '../model/edge.js'
import type {Machine} from '../model/machine.js'
import type {Hashed} from '../model/tree.js'

export type PinInput = Hashed & {readonly edges: readonly Edge[]; readonly margin: number}

export type PinOutput = Hashed & {
  readonly pins: readonly Edge[]
  readonly demoted: readonly Edge[]
  readonly moved: readonly Moved[]
}

export type PinMachine = Machine<PinInput, PinOutput>
