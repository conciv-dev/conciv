import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Delta} from '../../src/model/check.js'
import type {Edge} from '../../src/model/edge.js'
import type {Revision} from '../../src/model/mapping.js'
import type {WidthRun} from '../../src/page/intervals.js'
import {groupedByCause, readEveryReading} from '../../src/tools/departures.js'
import type {Looked} from '../../src/tools/schemas.js'

describe('the answer counts causes, and a cause carries every place it was seen', () => {
  const ROUTE = '/pricing-01'

  const REVISION = '3' as Revision

  const REGION = '2547:18348'

  const INTERVAL: WidthRun = {from: 360, to: 1920, fromEdge: 'range', toEdge: 'range'}

  const WIDTH = 1440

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

  const flow = (input: {
    readonly design: string
    readonly page: string
    readonly axis: Extract<Hint, {kind: 'flow'}>['axis']
  }): Hint => ({
    kind: 'flow',
    target: {model: 'dom', key: input.page},
    design: {model: 'fom', key: input.design},
    axis: input.axis,
    wrap: 'none',
    align: 'start',
    justify: 'start',
  })

  const pair = (input: {readonly design: string; readonly page: string}): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: input.design},
    right: {model: 'dom', key: input.page},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    pinned: false,
    moved: null,
  })

  const departs = (input: {
    readonly design: string
    readonly page: string
    readonly axis: Extract<Hint, {kind: 'flow'}>['axis']
    readonly observed: string
  }): Delta => ({
    pair: pair({design: input.design, page: input.page}),
    address: {names: 'node', node: {model: 'dom', key: input.page}},
    hint: flow({design: input.design, page: input.page, axis: input.axis}),
    stands: 'confident',
    honoured: 'violated',
    observed: input.observed,
    commonRegion: null,
    expectedByChance: 0.25,
  })

  const grouped = (deltas: readonly Delta[]) =>
    groupedByCause(
      readEveryReading({
        route: ROUTE,
        revision: REVISION,
        region: REGION,
        intervals: [{interval: INTERVAL, width: WIDTH, hints: deltas.map((one) => one.hint), deltas}],
        pairs: deltas.map((one) => one.pair),
        named: [],
        places: [],
        pixels: TOOK_NO_SHOT,
        dom: null,
      }),
    )

  const NOTHING = 0

  const run = (from: number, to: number): WidthRun => ({from, to, fromEdge: 'bisected', toEdge: 'bisected'})

  const overIntervals = (
    read: readonly {readonly interval: WidthRun; readonly width: number; readonly deltas: readonly Delta[]}[],
  ) =>
    readEveryReading({
      route: ROUTE,
      revision: REVISION,
      region: REGION,
      intervals: read.map((one) => ({
        interval: one.interval,
        width: one.width,
        hints: one.deltas.map((delta) => delta.hint),
        deltas: one.deltas,
      })),
      pairs: read.flatMap((one) => one.deltas.map((delta) => delta.pair)),
      named: [],
      places: [],
      pixels: TOOK_NO_SHOT,
      dom: null,
    })

  it('answers a page that departs nowhere with no cause, joins two nodes that state and render the same thing into one cause carrying both places, keeps two nodes that render different things apart, reports a cause seen once no differently, and loses no place it reported before', () => {
    expect(
      grouped([]),
      'a pair with no departures answers with no cause at all, rather than an empty group standing for one',
    ).toEqual([])

    const theme = [
      departs({design: '2547:1', page: 'a', axis: 'row', observed: 'column'}),
      departs({design: '2547:2', page: 'b', axis: 'row', observed: 'column'}),
    ]
    const [together] = grouped(theme)

    expect(
      grouped(theme),
      'two nodes the design states the same thing for, which the page renders the same other thing at, are one cause and one fix',
    ).toHaveLength(1)
    expect(
      together?.cause,
      'the cause names the kind, what the design states and what the check answered, and no node',
    ).toEqual({
      kind: 'flow',
      states: {align: 'start', axis: 'row', justify: 'start', wrap: 'none'},
      answer: {answered: 'scored', verdict: 'violated', observed: 'column'},
    })
    expect(
      together?.seen.map((one) => `${one.design.key} at ${one.widths.map(String).join(',')}`),
      'the cause carries every place it was seen, so a reader gets from the cause to each node it must confirm the fix at',
    ).toEqual(['2547:1 at 1440', '2547:2 at 1440'])

    const apart = [
      ...theme,
      departs({design: '2547:3', page: 'c', axis: 'row', observed: 'layered'}),
      departs({design: '2547:4', page: 'd', axis: 'column', observed: 'column'}),
    ]
    const causes = grouped(apart)

    expect(
      causes.map((one) => [
        one.cause.states['axis'],
        one.cause.answer.answered === 'scored' ? one.cause.answer.observed : null,
      ]),
      'the same kind and the same property is not the same cause: a node the page renders something else at is a second fix and stays a second cause, and so is a node the design states something else for',
    ).toEqual([
      ['row', 'column'],
      ['row', 'layered'],
      ['column', 'column'],
    ])
    expect(
      causes.map((one) => one.seen.length),
      'a cause seen at one node is a group of one, with no threshold and no special case between it and a cause seen at many',
    ).toEqual([2, 1, 1])
    expect(
      causes.flatMap((one) => one.seen),
      'every place the node-by-node answer reported is still reported, once, so grouping joins and never reduces',
    ).toEqual(
      readEveryReading({
        route: ROUTE,
        revision: REVISION,
        region: REGION,
        intervals: [{interval: INTERVAL, width: WIDTH, hints: apart.map((one) => one.hint), deltas: apart}],
        pairs: apart.map((one) => one.pair),
        named: [],
        places: [],
        pixels: TOOK_NO_SHOT,
        dom: null,
      }),
    )
    expect(
      causes.filter((one) => one.seen.length === NOTHING),
      'no cause stands for nothing: a group with no place would be a finding nobody can confirm',
    ).toEqual([])
  })

  it('reports a statement the check answered the same way at the next interval once, over the run of widths it holds, keeps a statement that changed at the next interval apart, and never joins two runs across an interval nothing was read at', () => {
    const same = {design: '2547:1', page: 'a', axis: 'row'} as const
    const held = overIntervals([
      {interval: run(360, 767), width: 375, deltas: [departs({...same, observed: 'column'})]},
      {interval: run(768, 1023), width: 900, deltas: [departs({...same, observed: 'column'})]},
      {interval: run(1024, 1920), width: 1440, deltas: [departs({...same, observed: 'column'})]},
    ])

    expect(
      held.map((one) => [one.interval, one.widths]),
      'one statement the page answered the same way at three consecutive intervals is one fact, carrying the run it holds over and every width it was read at',
    ).toEqual([[{from: 360, to: 1920, fromEdge: 'bisected', toEdge: 'bisected'}, [375, 900, 1440]]])

    const changed = overIntervals([
      {interval: run(360, 767), width: 375, deltas: [departs({...same, observed: 'column'})]},
      {interval: run(768, 1920), width: 1440, deltas: [departs({...same, observed: 'layered'})]},
    ])

    expect(
      changed.map((one) => [one.interval.from, one.interval.to, one.widths]),
      'a statement the page answers differently at the next interval is a second fact and stays a second departure',
    ).toEqual([
      [360, 767, [375]],
      [768, 1920, [1440]],
    ])

    const apartAcrossAGap = overIntervals([
      {interval: run(360, 767), width: 375, deltas: [departs({...same, observed: 'column'})]},
      {interval: run(1024, 1920), width: 1440, deltas: [departs({...same, observed: 'column'})]},
    ])

    expect(
      apartAcrossAGap.map((one) => [one.interval.from, one.interval.to, one.widths]),
      'a width nothing was read at is not a width the statement holds at, so two runs either side of one stay two departures',
    ).toEqual([
      [360, 767, [375]],
      [1024, 1920, [1440]],
    ])

    expect(
      groupedByCause(held).map((one) => one.seen.length),
      'joining the readings of one statement leaves the cause it belongs to exactly where it was',
    ).toEqual([1])
  })
})
