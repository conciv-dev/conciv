import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import type {Dialect} from '../../src/model/dialect.js'
import type {DesignRef} from '../../src/tools/schemas.js'
import {
  baselineDesign,
  formatRun,
  movedBetween,
  printRecord,
  sweepDesign,
  type Channel,
  type Deviation,
  type Finding,
  type RunRecord,
  type Scenario,
} from '../utils/design-run.js'

describe('the check reports where the page departs from the design it was built from, and nowhere outside the subtree it touched', () => {
  const PROJECT = '/repo'

  const ROUTE = '/chal1-figma3'

  const DESIGN: DesignRef = {file: 'figma3-tagged-nodes', node: '0:1'}

  const SECOND_ROUTE = '/chal1-figma'

  const SECOND_DESIGN: DesignRef = {file: 'figma-tagged-nodes', node: '0:1'}

  const SPACED_CHANNELS: readonly Channel[] = [
    'retext',
    'padding',
    'gap',
    'font size',
    'fill',
    'control',
    'flow',
    'reflow',
    'paint',
    'align',
  ]

  const FRAMED_CHANNELS: readonly Channel[] = ['media']

  const BEYOND_BASELINE = '2'

  const REUSED_WHERE_THE_PAGE_HASH_READS_THE_DOM_ALONE = '1'

  const DEPARTS: Finding['verdict'] = 'violated'

  const retext = (page: string): Deviation => ({
    edit: {does: 'retext', side: 'right', target: {model: 'dom', key: page}, to: 'Nothing like what it said'},
  })

  const padded = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'padding', value: '32px'}], moves: 'inset', by: 8},
  })

  const spread = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'column-gap', value: '32px'}], moves: 'spread', by: 8},
  })

  const smaller = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'font-size', value: '36px'}], moves: 'none', by: 0},
  })

  const repainted = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'background-color', value: '#ededed'}], moves: 'none', by: 0},
  })

  const turned = (page: string): Deviation => ({
    restyle: {
      key: page,
      styles: [
        {property: 'display', value: 'flex'},
        {property: 'flex-direction', value: 'column'},
      ],
      moves: 'none',
      by: 0,
    },
  })

  const CROWDED_BY = 320

  const crowded = (page: string): Deviation => ({restyle: {key: page, styles: [], moves: 'crowd', by: CROWDED_BY}})

  const recoloured = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'color', value: '#777777'}], moves: 'none', by: 0},
  })

  const ABUTS_THE_ONE_BEFORE_IT = 0

  const unpushed = (page: string): Deviation => ({
    restyle: {key: page, styles: [], moves: 'pull', by: ABUTS_THE_ONE_BEFORE_IT},
  })

  const untagged = (page: string): Deviation => ({
    edit: {does: 'rename', side: 'right', target: {model: 'dom', key: page}, to: 'div'},
  })

  const refitted = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'object-fit', value: 'none'}], moves: 'none', by: 0},
  })

  const tucked = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'margin-top', value: '6px'}], moves: 'tuck', by: 6},
  })

  const deviations: Readonly<Record<Channel, (page: string) => Deviation>> = {
    retext,
    padding: padded,
    gap: spread,
    'font size': smaller,
    fill: repainted,
    control: untagged,
    flow: turned,
    reflow: crowded,
    paint: recoloured,
    align: unpushed,
    media: refitted,
    bleed: tucked,
  }

  const INK: Dialect = {
    tokens: [
      {
        name: '--ink',
        value: '#000000',
        scheme: 'any',
        condition: '',
        roles: ['color'],
        source: 'the channel that proves the paint reader',
        from: 'parsed',
      },
    ],
    utilities: [],
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  }

  const dialects: Readonly<Record<Channel, Dialect | null>> = {
    retext: null,
    padding: null,
    gap: null,
    'font size': null,
    fill: null,
    control: null,
    flow: null,
    reflow: null,
    paint: INK,
    align: null,
    media: null,
    bleed: null,
  }

  const readOutside = (record: RunRecord): readonly string[] =>
    (record.touched?.outside ?? []).map((move) => `${move.page} ${move.kind}`)

  const movedAt = (record: RunRecord, baseline: RunRecord, page: string): readonly string[] =>
    movedBetween(baseline, record)
      .filter((move) => move.page === page)
      .map((move) => `${move.kind} ${move.before ?? 'none'} -> ${move.after ?? 'none'}`)

  const misreadAt = (record: RunRecord, baseline: RunRecord, page: string): readonly string[] =>
    movedBetween(baseline, record)
      .filter((move) => move.page === page && move.verdict !== DEPARTS)
      .map((move) => `${move.kind} ${move.verdict ?? 'no verdict'}`)

  const departuresIn = (record: RunRecord): readonly string[] =>
    record.findings
      .filter((finding) => finding.verdict === DEPARTS)
      .map((finding) => `${finding.design}/${finding.page} ${finding.kind} ${finding.observed ?? 'nothing observed'}`)

  const departsNowhere = (named: string, record: RunRecord): void => {
    const departures = departuresIn(record)
    expect
      .soft(
        departures,
        `${named}: an undeviated page departs nowhere, and this one reports ${departures.join(' | ') || 'no departure'}`,
      )
      .toEqual([])
  }

  it('settles one corpus target as its own baseline, then reports for each of a retext, a padding, a gap, a font size, a fill, a control role, a flow, a reflow, a paint and an align whether the finding at the node that moved moved with it, and nothing moved outside the subtree the deviation touched', async () => {
    const baseline = await baselineDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-baseline-'),
      run: {route: ROUTE, design: DESIGN, by: 'test'},
    })
    printRecord('baseline', baseline)
    expect(baseline.paired).toBe(true)
    expect(baseline.revision).toBe('1')
    expect(baseline.facts.structure).toBe('flat-assignment')
    expect(baseline.facts.designHash).not.toBe('')
    expect(baseline.matched).toBeGreaterThan(0)
    expect(baseline.findings).not.toHaveLength(0)
    expect(formatRun(baseline)).toContain('slots nearness=normalized-gaussian-wasserstein')

    expect(
      baseline.targets.map((target) => target.channel).filter((channel) => SPACED_CHANNELS.includes(channel)),
      'every channel has a design node that states the property it deviates',
    ).toEqual(SPACED_CHANNELS)

    departsNowhere('baseline', baseline)

    const spaced = baseline.targets.filter((target) => SPACED_CHANNELS.includes(target.channel))
    const pages = new Map<string, string>(spaced.map((target) => [target.channel, target.page ?? '']))
    const scenarios: readonly Scenario[] = spaced.map((target) => ({
      named: target.channel,
      deviation: deviations[target.channel](target.page ?? ''),
      departs: DEPARTS,
      dialect: dialects[target.channel],
    }))
    const differentials = await sweepDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-deviated-'),
      run: {route: ROUTE, design: DESIGN, by: 'test'},
      scenarios,
      keep: printRecord,
    })

    for (const {named, baseline: held, deviated} of differentials) {
      const page = pages.get(named) ?? ''
      expect.soft(held.revision, `${named} did not settle its own baseline first`).toBe('1')
      departsNowhere(`${named} baseline`, held)
      const recorded = deviated.touched?.page ?? null
      const wanted = page === '' ? null : page
      expect.soft(recorded, `${named}: recorded no touched subtree, so the scenario deviated nothing`).not.toBeNull()
      expect
        .soft(recorded, `${named}: touched page ${recorded ?? 'none'} is not the target page ${wanted ?? 'none'}`)
        .toBe(wanted)
      expect.soft(movedAt(deviated, held, page), `${named} is blind at ${page}`).not.toEqual([])
      const misread = misreadAt(deviated, held, page)
      expect
        .soft(
          misread,
          `${named}: the deviated node reports ${misread.join(' ') || 'nothing but a departure'} rather than a departure`,
        )
        .toEqual([])
      expect.soft(readOutside(deviated), `${named} moved a finding outside the subtree rooted at ${page}`).toEqual([])
    }

    const mints: Readonly<Record<Channel, string>> = {
      retext: BEYOND_BASELINE,
      padding: BEYOND_BASELINE,
      gap: BEYOND_BASELINE,
      'font size': BEYOND_BASELINE,
      fill: BEYOND_BASELINE,
      control: BEYOND_BASELINE,
      flow: REUSED_WHERE_THE_PAGE_HASH_READS_THE_DOM_ALONE,
      reflow: BEYOND_BASELINE,
      paint: BEYOND_BASELINE,
      align: BEYOND_BASELINE,
      media: BEYOND_BASELINE,
      bleed: BEYOND_BASELINE,
    }

    expect(
      differentials.map(({named, deviated}) => `${named} ${deviated.revision}`),
      'a deviation that reprints the page mints a revision beyond its own baseline, and one that only restyles it reuses the row the page hash already names',
    ).toEqual(spaced.map((target) => `${target.channel} ${mints[target.channel]}`))
  })
  it('settles a second corpus target, whose design states an image box and an edge that runs past its frame, and reports for each of those two whether the finding at the node that moved moved with it, and nothing moved outside the subtree the deviation touched', async () => {
    const baseline = await baselineDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-framed-baseline-'),
      run: {route: SECOND_ROUTE, design: SECOND_DESIGN, by: 'test'},
    })
    printRecord('framed baseline', baseline)
    expect(baseline.paired).toBe(true)

    const framed = baseline.targets.filter((target) => FRAMED_CHANNELS.includes(target.channel))
    expect(
      framed.map((target) => target.channel),
      'this design states both an image box and an edge that runs past its frame',
    ).toEqual(FRAMED_CHANNELS)
    expect(
      framed.filter((target) => target.page === null).map((target) => target.channel),
      'each of the two states its fact at a design node the page is paired to',
    ).toEqual([])

    const pages = new Map<string, string>(framed.map((target) => [target.channel, target.page ?? '']))
    const scenarios: readonly Scenario[] = framed.map((target) => ({
      named: target.channel,
      deviation: deviations[target.channel](target.page ?? ''),
      departs: DEPARTS,
      dialect: dialects[target.channel],
    }))
    const differentials = await sweepDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-framed-deviated-'),
      run: {route: SECOND_ROUTE, design: SECOND_DESIGN, by: 'test'},
      scenarios,
      keep: printRecord,
    })

    for (const {named, baseline: held, deviated} of differentials) {
      const page = pages.get(named) ?? ''
      expect.soft(movedAt(deviated, held, page), `${named} is blind at ${page}`).not.toEqual([])
      const misread = misreadAt(deviated, held, page)
      expect
        .soft(
          misread,
          `${named}: the deviated node reports ${misread.join(' ') || 'nothing but a departure'} rather than a departure`,
        )
        .toEqual([])
      expect.soft(readOutside(deviated), `${named} moved a finding outside the subtree rooted at ${page}`).toEqual([])
    }
  })
})
