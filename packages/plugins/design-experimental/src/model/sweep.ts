import type {Retention} from '../pairing/retention.js'
import type {Machine} from './machine.js'

export type SweptAsset = {
  readonly digest: string
  readonly bytes: number
  readonly at: number
  readonly reachable: boolean
}

export type SweepInput = {
  readonly assets: readonly SweptAsset[]
  readonly now: number
  readonly retention: Retention
}

export type SweepStopped = 'under the ceiling' | 'nothing left to take' | 'budget spent'

export type SweepOutput = {
  readonly take: readonly string[]
  readonly bytes: number
  readonly held: number
  readonly stopped: SweepStopped
}

export type SweepMachine = Machine<SweepInput, SweepOutput>

export type Swept = {
  readonly took: readonly string[]
  readonly bytes: number
  readonly held: number
  readonly kept: number
  readonly stopped: SweepStopped | 'a sweep was already running'
  readonly plan: boolean
}

export type RevisionTable = 'ballots' | 'culled' | 'observations'

export type StoreSwept = {
  readonly ballots: Swept
  readonly observations: Swept
  readonly designs: Swept
}
