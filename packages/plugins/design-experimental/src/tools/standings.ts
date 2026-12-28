import type {Delta, Scored} from '../model/check.js'
import type {RunScored} from '../model/run.js'
import {seenAt, type Mapping, type StandingAt, type StandingEntry} from '../model/mapping.js'
import type {Ref} from '../model/ref.js'

const UNPAIRED: readonly string[] = ['orphan', 'lost']

export const PAIRED: readonly string[] = ['matched', 'tentative']

const pairedAs = (at: StandingAt): string => `${at.kind}|${seenAt(at.left)}`

const stillPaired = (standings: readonly StandingEntry[]): ReadonlySet<string> =>
  new Set(standings.flatMap((entry) => (PAIRED.includes(entry.standing.state) ? [pairedAs(entry.at)] : [])))

export const readUnpaired = (mapping: Mapping): readonly Ref[] => {
  const paired = stillPaired(mapping.standings)
  return mapping.standings.flatMap((entry) =>
    UNPAIRED.includes(entry.standing.state) && !paired.has(pairedAs(entry.at)) ? [entry.at.left] : [],
  )
}

export const readPins = (mapping: Mapping): number => mapping.edges.filter((edge) => edge.pinned).length

const counted = (deltas: readonly Delta[], honoured: Delta['honoured']): number =>
  deltas.filter((delta) => delta.honoured === honoured).length

export const readScored = (input: {
  readonly mapping: Mapping
  readonly complete: boolean
  readonly readings: number
  readonly deltas: readonly Delta[]
}): Scored => {
  const unpaired = readUnpaired(input.mapping)
  return {
    deltas: input.deltas,
    coverage: {paired: input.mapping.edges, missing: unpaired},
    settled: input.mapping.standings.every((entry) => entry.standing.state === 'matched'),
    readings: input.readings,
    unrendered: input.complete ? [] : unpaired,
    counts: {
      much: counted(input.deltas, 'violated'),
      noticeably: counted(input.deltas, 'advisory'),
      pins: readPins(input.mapping),
      other: unpaired.length,
    },
  }
}

export const readRunScored = (scored: Scored): RunScored => ({
  deltasReported: scored.deltas.length,
  deltasHonoured: counted(scored.deltas, 'honoured'),
  deltasViolated: scored.counts.much,
  deltasAdvisory: scored.counts.noticeably,
  pins: scored.counts.pins,
  unpaired: scored.counts.other,
})
