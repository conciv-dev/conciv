import type {ChosenStrategies} from '../services/chosen.js'
import type {Band, Revision} from './mapping.js'
import type {Tolerances} from './nodes.js'

export type Sighting = {readonly revision: Revision; readonly observation: string}

export type Timings = {
  readonly designMs: number
  readonly measureMs: number
  readonly pairMs: number
  readonly totalMs: number
}

export type RunFacts = {
  readonly strategies: ChosenStrategies
  readonly tolerances: Tolerances
  readonly band: Band
  readonly designHash: string
  readonly pageHash: string
  readonly timings: Timings
  readonly traceId: string | null
}
