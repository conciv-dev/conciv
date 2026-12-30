import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Edge} from '../../src/model/edge.js'
import type {Delta} from '../../src/model/check.js'
import type {Looked} from '../../src/tools/schemas.js'
import type {WidthRun} from '../../src/page/intervals.js'
import {findingWrites} from '../../src/store/findings.js'
import {readExpressible} from '../../src/tools/expressible.js'
import {groupedByCause, readEveryReading} from '../../src/tools/departures.js'

describe('a width a check read is a width the store keeps', () => {
  const REGION = '2547:18348'

  const DESIGN = '408:1243'

  const PAGE = '18'

  const INTERVAL: WidthRun = {from: 360, to: 1920, fromEdge: 'range', toEdge: 'range'}

  const NARROW = 768

  const WIDE = 1440

  const FILED = {target: 1, revision: 9, region: REGION, at: 1_700_000_000}

  const TOOK_NO_SHOT: Looked = {
    page: null,
    design: null,
    compared: null,
    differences: [],
    unattributed: [],
    pairs: [],
    sides: [],
    unweighed: [],
    unread: [{level: 'shot', at: null, reason: 'this run compared no pictures'}],
  }

  const pair: Edge = {
    kind: 'fom-dom',
    left: {model: 'fom', key: DESIGN},
    right: {model: 'dom', key: PAGE},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    moved: null,
  }

  const hint: Hint = {
    kind: 'text',
    target: {model: 'dom', key: PAGE},
    design: {model: 'fom', key: DESIGN},
    says: 'Save',
    renders: 'Submit',
    difference: 'different-words',
    otherwise: [],
  }

  const departs: Delta = {
    pair,
    address: {names: 'node', node: {model: 'dom', key: PAGE}},
    hint,
    stands: 'confident',
    honoured: 'violated',
    observed: 'Submit',
    commonRegion: {model: 'fom', key: DESIGN},
    expectedByChance: 0.25,
  }

  const rowsWritten = (input: {
    readonly widths: readonly number[]
    readonly hints: readonly Hint[]
    readonly deltas: readonly Delta[]
  }) =>
    findingWrites({
      filed: FILED,
      readings: groupedByCause({
        pixels: TOOK_NO_SHOT,
        readings: readEveryReading({
          intervals: input.widths.map((width) => ({
            interval: INTERVAL,
            width,
            hints: input.hints,
            deltas: input.deltas,
          })),
          pairs: [pair],
          named: [],
          places: [],
          pixels: TOOK_NO_SHOT,
          dom: null,
        }),
      }),
    })

  const writtenAt = (widths: readonly number[]) => rowsWritten({widths, hints: [hint], deltas: [departs]})

  it('keeps both widths of a statement read twice inside one structural interval, and reports nothing dropped', () => {
    const written = writtenAt([NARROW, WIDE])

    expect(
      written.rows.map((row) => [row.widthFrom, row.widthTo, row.widths]),
      'two requested widths inside one interval are two measurements of one statement, so the row the store keeps names both of them',
    ).toEqual([[360, 1920, [NARROW, WIDE]]])
    expect(
      written.repeated,
      'a reading joined into the row before it lost no measurement, so it is not counted as a reading the write kept the first of',
    ).toBe(0)
  })

  it('counts no delta for a hint its own vocabulary cannot express, so a tally of the deltas counts the readings the store keeps', () => {
    const unexpressed: Hint = {
      kind: 'media',
      target: {model: 'dom', key: PAGE},
      design: {model: 'fom', key: DESIGN},
      as: 'photo',
      ratio: null,
      size: null,
      fit: 'cover',
      decorative: null,
    }
    const declined: Delta = {...departs, hint: unexpressed, honoured: 'advisory', observed: null, expectedByChance: 1}
    const read = readExpressible([hint, unexpressed])

    expect(
      read.unexpressible.map((said) => said.kind),
      'a photo whose ratio the design states nowhere is a media hint the vocabulary declines',
    ).toEqual(['media'])
    expect(read.hints).toEqual([hint])

    const counted = rowsWritten({widths: [WIDE], hints: [hint, unexpressed], deltas: [departs, declined]})
    const expressed = rowsWritten({widths: [WIDE], hints: read.hints, deltas: [departs]})

    expect(
      counted.rows.length,
      'a declined hint is reported in unexpressible and never as a reading, so a delta read from it is a delta no row answers',
    ).toBe(1)
    expect(
      expressed.rows.length,
      'reading the deltas from the expressible hints alone leaves one delta per row, which is what a run tally counts',
    ).toBe(1)
  })
})
