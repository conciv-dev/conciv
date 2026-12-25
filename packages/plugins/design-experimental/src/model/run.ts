import type {ChosenStrategies} from '../services/chosen.js'
import type {Band} from './mapping.js'
import type {Tolerances} from './nodes.js'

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
  readonly widthProbes: number
}

export type RunPairs = {
  readonly matched: number
  readonly tentative: number
  readonly lost: number
  readonly orphaned: number
}

export type RunScored = {
  readonly deltasReported: number
  readonly deltasHonoured: number
  readonly deltasViolated: number
  readonly deltasAdvisory: number
  readonly pins: number
  readonly unpaired: number
}
