import type {Judged} from '../model/check.js'
import type {Machine} from '../model/machine.js'
import type {Hashed} from '../model/tree.js'
import type {Verdict} from '../tools/schemas.js'

export type VerdictInput = Hashed & Judged

export type VerdictOutput = Hashed & {readonly verdict: Verdict}

export type VerdictMachine = Machine<VerdictInput, VerdictOutput>
