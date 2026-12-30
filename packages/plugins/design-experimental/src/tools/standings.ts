import type {RunScored} from '../model/run.js'
import type {Delta, Scored} from '../model/check.js'
import {type Mapping, PAIRED_STATES, readUnpaired} from '../model/mapping.js'

export const PAIRED: readonly string[] = PAIRED_STATES

export {readUnpaired}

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
    coverage: {
      paired: input.mapping.edges,
      missing: unpaired,
      tentative: input.mapping.standings.flatMap(({standing}) =>
        standing.state === 'tentative' ? [{design: standing.edge.left, page: standing.edge.right}] : [],
      ),
      lost: input.mapping.standings.flatMap(({standing}) =>
        standing.state === 'lost' ? [{design: standing.was.left, page: standing.was.right}] : [],
      ),
    },
    settled: input.mapping.standings.every((entry) => entry.standing.state === 'matched'),
    readings: input.readings,
    unrendered: input.complete ? [] : unpaired,
    counts: {
      much: counted(input.deltas, 'violated'),
      noticeably: counted(input.deltas, 'advisory'),
      other: unpaired.length,
    },
  }
}

export const readRunScored = (scored: Scored): RunScored => ({
  deltasReported: scored.deltas.length,
  deltasHonoured: counted(scored.deltas, 'honoured'),
  deltasViolated: scored.counts.much,
  deltasAdvisory: scored.counts.noticeably,
  unpaired: scored.counts.other,
})
