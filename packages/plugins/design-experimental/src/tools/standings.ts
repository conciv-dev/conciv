import type {Delta, Scored} from '../model/check.js'
import type {RunScored} from '../model/run.js'
import type {Mapping} from '../model/mapping.js'
import type {Ref} from '../model/ref.js'

const UNPAIRED: readonly string[] = ['orphan', 'lost']

export const readUnpaired = (mapping: Mapping): readonly Ref[] =>
  mapping.standings.flatMap((entry) => (UNPAIRED.includes(entry.standing.state) ? [entry.at.left] : []))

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
    coverage: {paired: input.mapping.edges, missing: unpaired, extra: []},
    compiled: true,
    settled: input.mapping.standings.every((entry) => entry.standing.state === 'matched'),
    readings: input.readings,
    unrendered: input.complete ? [] : unpaired,
    counts: {
      current: {
        much: counted(input.deltas, 'violated'),
        noticeably: counted(input.deltas, 'advisory'),
        pins: readPins(input.mapping),
        other: unpaired.length,
      },
      previous: null,
    },
  }
}

export const readRunScored = (scored: Scored): RunScored => ({
  deltasReported: scored.deltas.length,
  deltasHonoured: counted(scored.deltas, 'honoured'),
  deltasViolated: scored.counts.current.much,
  deltasAdvisory: scored.counts.current.noticeably,
  pins: scored.counts.current.pins,
  unpaired: scored.counts.current.other,
})
