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
    groupedByCause({
      pixels: TOOK_NO_SHOT,
      readings: readEveryReading({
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
    })

  const honours = (input: {
    readonly design: string
    readonly page: string
    readonly axis: Extract<Hint, {kind: 'flow'}>['axis']
  }): Delta => ({
    ...departs({...input, observed: input.axis}),
    honoured: 'honoured',
    observed: input.axis,
  })

  const BOX = {x: 0, y: 0, w: 10, h: 10}

  const weighedPair = (input: {
    readonly design: string
    readonly page: string
    readonly pixels: number
    readonly differing: number
  }): Looked['pairs'][number] => ({
    level: 'asset',
    target: {model: 'dom', key: input.page},
    design: {model: 'fom', key: input.design},
    box: BOX,
    cut: {sides: 'page', inPage: BOX, reason: 'the design side states no reach of its own'},
    pixels: input.pixels,
    differing: input.differing,
    excluded: 0,
    pictures: {pictured: 'unread', reason: 'this run kept no crop of the pair'},
    registered: {put: 'unread', reason: 'the two crops carry no edge to register'},
  })

  const excludedPair = (input: {
    readonly design: string
    readonly page: string
    readonly excluded: number
  }): Looked['pairs'][number] => ({
    ...weighedPair({design: input.design, page: input.page, pixels: 0, differing: 0}),
    excluded: input.excluded,
  })

  const weighed = (pairs: readonly Looked['pairs'][number][]): Looked => ({
    page: 'page',
    design: 'design',
    compared: {
      region: {x: 0, y: 0, w: 100, h: 100},
      outside: {page: 0, design: 0},
      scale: 1,
      differing: 10000,
      text: {left: 'out', pixels: 0, differing: 0, reason: 'the glyph boxes were left out of the comparison'},
    },
    differences: [],
    unattributed: [],
    pairs: [...pairs],
    sides: [],
    unweighed: [],
    unread: [],
  })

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
      groupedByCause({readings: held, pixels: TOOK_NO_SHOT}).map((one) => one.seen.length),
      'joining the readings of one statement leaves the cause it belongs to exactly where it was',
    ).toEqual([1])
  })
  it('weighs each cause by the pixels of the pairs it was read at, weighs one whose pairs the glyph boxes covered whole by the area left out instead, orders the measured above that proxy and the proxy above a pass that saw nothing differ, and says when the pass weighed and excluded nothing', () => {
    const read = [
      departs({design: 'wide-1', page: 'w1', axis: 'row', observed: 'column'}),
      departs({design: 'wide-2', page: 'w2', axis: 'row', observed: 'column'}),
      departs({design: 'narrow', page: 'n', axis: 'column', observed: 'row'}),
      departs({design: 'glyphs', page: 'g', axis: 'row', observed: 'layered'}),
      departs({design: 'agreed', page: 'ag', axis: 'column', observed: 'layered'}),
      departs({design: 'unseen', page: 'u', axis: 'layered', observed: 'row'}),
      honours({design: 'busiest', page: 'b', axis: 'row'}),
    ]
    const pixels = weighed([
      weighedPair({design: 'wide-1', page: 'w1', pixels: 600, differing: 300}),
      weighedPair({design: 'wide-2', page: 'w2', pixels: 400, differing: 200}),
      weighedPair({design: 'narrow', page: 'n', pixels: 900, differing: 100}),
      excludedPair({design: 'glyphs', page: 'g', excluded: 20480}),
      weighedPair({design: 'agreed', page: 'ag', pixels: 7000, differing: 0}),
      weighedPair({design: 'busiest', page: 'b', pixels: 5000, differing: 4000}),
    ])
    const ordered = groupedByCause({
      pixels,
      readings: readEveryReading({
        route: ROUTE,
        revision: REVISION,
        region: REGION,
        intervals: [{interval: INTERVAL, width: WIDTH, hints: read.map((one) => one.hint), deltas: read}],
        pairs: read.map((one) => one.pair),
        named: [],
        places: [],
        pixels,
        dom: null,
      }),
    })

    expect(
      ordered.map((one) => [one.seen.map((seen) => seen.design.key).join(','), one.weighs]),
      'a cause weighs the pixels of every pair it was read at, the departure accounting for most of the differing ones comes first, a departure whose pairs the comparison left out whole is weighed by that area under a weight of its own and sits below every departure the pass saw differ and above one it saw nothing differ at, a departure the pass weighed and excluded nothing at says so rather than reading as weighing zero, and what the page honours sits below every departure however much of the picture it covers',
    ).toEqual([
      ['wide-1,wide-2', {weighed: 'pixels', pairs: 2, pixels: 1000, differing: 500}],
      ['narrow', {weighed: 'pixels', pairs: 1, pixels: 900, differing: 100}],
      ['glyphs', {weighed: 'excluded', pairs: 1, excluded: 20480, reason: expect.any(String)}],
      ['agreed', {weighed: 'pixels', pairs: 1, pixels: 7000, differing: 0}],
      ['unseen', {weighed: 'none', reason: expect.any(String)}],
      ['busiest', {weighed: 'pixels', pairs: 1, pixels: 5000, differing: 4000}],
    ])
    expect(
      ordered.every((one) => one.seen.length > NOTHING),
      'ordering the causes drops none of them',
    ).toBe(true)
  })
})
