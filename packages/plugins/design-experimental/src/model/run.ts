import type {Slot} from '../pairing/strategies.js'
import type {Band} from './mapping.js'
import type {Tolerances} from './nodes.js'

export type ChosenStrategies = Readonly<Record<Slot, string>>

export type SlotApart = {readonly slot: string; readonly one: string; readonly other: string}

export const strategiesApart = (one: ChosenStrategies, other: ChosenStrategies): readonly SlotApart[] => {
  const slots: Readonly<Record<Slot, readonly [string, string]>> = {
    nearness: [one.nearness, other.nearness],
    assignment: [one.assignment, other.assignment],
    text: [one.text, other.text],
    structure: [one.structure, other.structure],
    naming: [one.naming, other.naming],
  }
  return Object.entries(slots).flatMap(([slot, [ran, against]]) =>
    ran === against ? [] : [{slot, one: ran, other: against}],
  )
}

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
