import {Buffer} from 'node:buffer'
import {join} from 'node:path'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {SessionId} from '@conciv/protocol/schema/session-id'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {readPixels} from '../../src/check/pixels.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import {MEASURED_TOLERANCES, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {DesignSource} from '../../src/services/design-source.js'
import {PageShots} from '../../src/services/page-shots.js'
import {pageShots, type PageDoor} from '../../src/shots/page-shots.js'
import {imageStoreLayer} from '../../src/store/images.js'
import {storeDbLayer} from '../../src/store/mapping-store.js'
import {RegionSchema, type DesignRef} from '../../src/tools/schemas.js'
import {corpusDesignSource} from '../utils/corpus/design-source.js'
import {loadPageSides, loadRecordedShotShortened} from '../utils/corpus/corpus.js'
import {SHOT_DEADLINE} from '../utils/shots.js'
import {
  baselineDesign,
  CHANNELS,
  formatRun,
  movedBetween,
  printRecord,
  sweepDesign,
  type Channel,
  type Deviation,
  type Finding,
  type Move,
  type RunRecord,
  type Scenario,
  type Styling,
} from '../utils/design-run.js'

describe('the check reports where the page departs from the design it was built from, and nowhere outside the subtree it touched', () => {
  const PROJECT = '/repo'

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

  const refitted = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'object-fit', value: 'none'}], moves: 'none', by: 0},
  })

  const untagged = (page: string): Deviation => ({
    edit: {does: 'rename', side: 'right', target: {model: 'dom', key: page}, to: 'div'},
  })

  const TUCKED_BY = 24

  const pulledInside = (page: string): Deviation => ({
    restyle: {key: page, styles: [], moves: 'tuck', by: TUCKED_BY},
  })

  const AGREEING_BORDER = '1px'

  const DEPARTING_BORDER = '4px'

  const redrawn = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'border-width', value: DEPARTING_BORDER}], moves: 'none', by: 0},
  })

  const STATED_SHADOW = 'rgb(1, 5, 17) 0px 8px 28px 0px'

  const DEPARTING_SHADOW = 'rgb(1, 5, 17) 0px 8px 40px 0px'

  const recast = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'box-shadow', value: DEPARTING_SHADOW}], moves: 'none', by: 0},
  })

  const NO_GROUND: readonly Styling[] = []

  const grounds: Readonly<Record<Channel, readonly Styling[]>> = {
    retext: NO_GROUND,
    padding: NO_GROUND,
    gap: NO_GROUND,
    'font size': NO_GROUND,
    fill: NO_GROUND,
    control: NO_GROUND,
    flow: NO_GROUND,
    reflow: NO_GROUND,
    paint: NO_GROUND,
    align: NO_GROUND,
    media: NO_GROUND,
    bleed: NO_GROUND,
    stroke: [{property: 'border-width', value: AGREEING_BORDER}],
    effect: [{property: 'box-shadow', value: STATED_SHADOW}],
  }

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
    bleed: pulledInside,
    stroke: redrawn,
    effect: recast,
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

  const WRITTEN_WIDTH = 0.6

  const EDGE_COLOURS: readonly string[] = ['#aeb9e1', '#343b4f', '#7e89ac', '#0b1739', '#e9eaf3', '#05c168']

  const EDGES: Dialect = {
    tokens: EDGE_COLOURS.map((value, at) => ({
      name: `--edge-${String(at)}`,
      value,
      scheme: 'any' as const,
      condition: '',
      roles: ['color' as const],
      source: 'the channel that proves a stroke is scored',
      from: 'parsed' as const,
    })),
    utilities: [
      {
        className: 'border',
        property: 'border-width',
        value: `${String(WRITTEN_WIDTH)}px`,
        condition: '',
        roles: ['spacing'],
        px: WRITTEN_WIDTH,
        source: 'the channel that proves a stroke is scored',
      },
    ],
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  }

  const CAST_LENGTHS: readonly number[] = [0, 8, 28]

  const SHADES: Dialect = {
    tokens: [
      {
        name: '--shade',
        value: '#010511',
        scheme: 'any',
        condition: '',
        roles: ['color'],
        source: 'the channel that proves an effect is scored',
        from: 'parsed',
      },
    ],
    utilities: CAST_LENGTHS.map((px) => ({
      className: `shadow-${String(px)}`,
      property: 'box-shadow',
      value: `${String(px)}px`,
      condition: '',
      roles: ['spacing' as const],
      px,
      source: 'the channel that proves an effect is scored',
    })),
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
    stroke: EDGES,
    effect: SHADES,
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
    media: REUSED_WHERE_THE_PAGE_HASH_READS_THE_DOM_ALONE,
    bleed: BEYOND_BASELINE,
    stroke: BEYOND_BASELINE,
    effect: BEYOND_BASELINE,
  }

  type Proving = {
    readonly named: string
    readonly route: string
    readonly design: DesignRef
    readonly channels: readonly Channel[]
  }

  const TARGETS: readonly Proving[] = [
    {
      named: 'figma3-tagged-nodes at /chal1-figma3',
      route: '/chal1-figma3',
      design: {file: 'figma3-tagged-nodes', node: '0:1'},
      channels: [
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
        'media',
      ],
    },
    {
      named: 'figma-tagged-nodes at /chal1-figma',
      route: '/chal1-figma',
      design: {file: 'figma-tagged-nodes', node: '408:1198'},
      channels: ['bleed'],
    },
    {
      named: 'figma4-tagged-nodes at /chal1-figma4',
      route: '/chal1-figma4',
      design: {file: 'figma4-tagged-nodes', node: '54:8622'},
      channels: ['stroke', 'effect'],
    },
  ]

  const readOutside = (record: RunRecord): readonly string[] =>
    (record.touched?.outside ?? []).map((move) => `${move.page} ${move.kind}`)

  const namesPage = (move: Move, page: string): boolean => move.page === page || move.node === page

  const movedAt = (record: RunRecord, baseline: RunRecord, page: string): readonly string[] =>
    movedBetween(baseline, record)
      .filter((move) => namesPage(move, page))
      .map((move) => `${move.kind} ${move.before ?? 'none'} -> ${move.after ?? 'none'}`)

  const misreadAt = (record: RunRecord, baseline: RunRecord, page: string): readonly string[] =>
    movedBetween(baseline, record)
      .filter((move) => namesPage(move, page) && move.verdict !== DEPARTS)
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

  const READS_TEXT = 'levels'

  const MISPAIRED_UNDER_A_BLIND_COST: readonly string[] = ['I54:8623;4024:49453', 'I54:8623;4024:49455']

  const DEPARTURES_OTHER_CHANNELS_OWN = 12

  it('settles a page of repeated cards without reporting the copy of one card against the copy of another, because the assignment cost reads the text', async () => {
    const baseline = await baselineDesign({
      project: PROJECT,
      directory: tempDir('design-thesis-repeated-'),
      run: {
        route: '/tag2-figma4-3-div',
        design: {file: 'figma4-tagged-nodes', node: '54:8622'},
        by: 'test',
        channels: CHANNELS,
        widths: PAGE_WIDTHS,
      },
    })
    printRecord('repeated cards', baseline)
    expect(baseline.paired).toBe(true)
    expect(
      baseline.facts.textStrategy,
      'the settings row names the text strategy the pairing actually ran, so a reader can tell what produced these rows',
    ).toBe(READS_TEXT)

    const departures = baseline.findings.filter((finding) => finding.verdict === DEPARTS)

    const misread = departures
      .filter((finding) => finding.kind === 'text')
      .map((finding) => `${finding.design}/${finding.page} says ${finding.observed ?? 'nothing'}`)
    expect(
      misread,
      'an undeviated page states the copy its design states, so a text departure here is one card paired against another',
    ).toEqual([])

    const atMispaired = departures
      .filter((finding) => MISPAIRED_UNDER_A_BLIND_COST.includes(finding.design))
      .map((finding) => `${finding.design}/${finding.page} ${finding.kind}`)
    expect(
      atMispaired,
      'the two nodes a blind cost sent to the wrong card depart nowhere once the cost can read what they say',
    ).toEqual([])

    expect(
      departures.length,
      'the departures other channels own are still reported, so reading the text silenced none of them',
    ).toBe(DEPARTURES_OTHER_CHANNELS_OWN)
  })

  it('proves every channel on one target or another, so none is dropped from both', () => {
    expect(TARGETS.flatMap((target) => target.channels).toSorted()).toEqual([...CHANNELS].toSorted())
  })

  for (const target of TARGETS)
    it(`settles ${target.named} as its own baseline, then reports for each of a ${target.channels.join(', a ')} whether the finding at the node that moved moved with it, and nothing moved outside the subtree the deviation touched`, async () => {
      const run = {
        route: target.route,
        design: target.design,
        by: 'test' as const,
        channels: target.channels,
        widths: PAGE_WIDTHS,
      }
      const baseline = await baselineDesign({
        project: PROJECT,
        directory: tempDir('design-thesis-baseline-'),
        run,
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
        baseline.targets.map((one) => one.channel),
        'every channel this target proves has a design node that states the property it deviates',
      ).toEqual(target.channels)

      departsNowhere('baseline', baseline)

      const pages = new Map<string, string>(baseline.targets.map((one) => [one.channel, one.page ?? '']))
      const scenarios: readonly Scenario[] = baseline.targets.map((one) => ({
        named: one.channel,
        ground: grounds[one.channel],
        deviation: deviations[one.channel](one.page ?? ''),
        departs: DEPARTS,
        dialect: dialects[one.channel],
      }))
      const differentials = await sweepDesign({
        project: PROJECT,
        directory: tempDir('design-thesis-deviated-'),
        run,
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

      expect(
        differentials.map(({named, deviated}) => `${named} ${deviated.revision}`),
        'a deviation that reprints the page mints a revision beyond its own baseline, and one that only restyles it reuses the row the page hash already names',
      ).toEqual(baseline.targets.map((one) => `${one.channel} ${mints[one.channel]}`))
    })
})

describe('a gap the project authors in a bracket is expressed, and one it authors as a raw length is stated unexpressed rather than taking the answer down', () => {
  const PROJECT = '/repo'

  const GAP: Channel = 'gap'

  const DEPARTS: Finding['verdict'] = 'violated'

  const SPREAD_TO = '32px'

  const STATED_GAP_PX = 24

  const STATED_GAP = `${String(STATED_GAP_PX)}px`

  const SPREAD_BY = 8

  const IN_A_BRACKET = 'a gap in a bracket'

  const AS_A_RAW_LENGTH = 'a gap token authored as a raw length'

  const spread = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'column-gap', value: SPREAD_TO}], moves: 'spread', by: SPREAD_BY},
  })

  const BRACKETED: Dialect = {
    tokens: [],
    utilities: [
      {
        className: `gap-x-[${STATED_GAP}]`,
        property: 'column-gap',
        value: STATED_GAP,
        condition: '',
        roles: ['spacing'],
        px: STATED_GAP_PX,
        source: 'the channel that proves a bracket utility is a vocabulary and not a defect',
      },
    ],
    scale: null,
    authored: () => null,
    containerQueries: false,
  }

  const RAW: Dialect = {
    tokens: [
      {
        name: '--gap',
        value: STATED_GAP,
        scheme: 'any',
        condition: '',
        roles: ['spacing'],
        source: 'the channel that proves an unexpressible token degrades',
        from: 'parsed',
      },
    ],
    utilities: [],
    scale: null,
    authored: () => STATED_GAP,
    containerQueries: false,
  }

  it('reads a bracket utility as the amount a gap names, and states a token whose authored form is a raw length as unexpressible while the rest of the answer stands', async () => {
    const run = {
      route: '/chal1-figma3',
      design: {file: 'figma3-tagged-nodes', node: '0:1'} as DesignRef,
      by: 'test' as const,
      channels: [GAP],
      widths: PAGE_WIDTHS,
    }
    const found = await baselineDesign({
      project: PROJECT,
      directory: tempDir('design-vocabulary-target-'),
      run,
    })
    printRecord('vocabulary target', found)
    const page = found.targets.find((one) => one.channel === GAP)?.page ?? ''
    expect(page, 'the gap channel found no page node to deviate').not.toBe('')

    const scenarios: readonly Scenario[] = [
      {named: IN_A_BRACKET, ground: [], deviation: spread(page), departs: DEPARTS, dialect: BRACKETED},
      {named: AS_A_RAW_LENGTH, ground: [], deviation: spread(page), departs: DEPARTS, dialect: RAW},
    ]
    const differentials = await sweepDesign({
      project: PROJECT,
      directory: tempDir('design-vocabulary-'),
      run,
      scenarios,
      keep: printRecord,
    })

    const recordNamed = (named: string): RunRecord => {
      const deviated = differentials.find((one) => one.named === named)?.deviated
      if (deviated === undefined) throw new Error(`no run for ${named}`)
      return deviated
    }

    const bracketed = recordNamed(IN_A_BRACKET)
    expect(
      bracketed.unexpressible.map((said) => said.reason),
      'a bracket utility is how a Tailwind project authors an absolute length, so no hint naming one is unexpressible',
    ).toEqual([])
    expect(
      bracketed.hints[GAP] ?? 0,
      'the gap the design states resolves to the bracket utility the project writes, so the answer carries a gap hint',
    ).toBeGreaterThan(0)

    const raw = recordNamed(AS_A_RAW_LENGTH)
    expect(
      raw.unexpressible.map((said) => said.kind),
      'a token whose authored form is a raw length is no authored form, and the gap hint naming it is stated unexpressed',
    ).toContain(GAP)
    expect(
      raw.unexpressible.every((said) => said.reason.includes('absolute length') && said.design !== null),
      'an unexpressible hint says why in its own field and names the design node it was read from',
    ).toBe(true)
    expect(raw.hints[GAP], 'a hint the vocabulary cannot express is not carried as a hint').toBeUndefined()
    expect(
      Object.keys(raw.hints).length,
      'a hint the vocabulary cannot express does not take the answer down with it',
    ).toBeGreaterThan(0)
    expect(raw.findings, 'the answer still reports the findings beside the unexpressible hint').not.toHaveLength(0)
  })
})

describe('the check compares a page region with a design node of another height over the region the two share, and states what lay outside it', () => {
  const SHOT_HEIGHT = 5

  const RECORDED_SIDE = 8

  const PATCH = 4

  const NONE = 0

  const SCALE = 1

  const ROUTE = '/chal1-figma3'

  const DESIGN: DesignRef = {file: 'figma3-tagged-nodes', node: '0:3'}

  const PAGE = {route: ROUTE, tab: BrowserTab.shape.id.parse('tab_9535e222-f724-48ac-8009-4c90c14ac2ed')}

  const TARGET = {model: 'dom', key: '1'} as const

  const RECORDED_PAGE = 'chal1-figma3-1'

  const RECORDED_DESIGN = 'figma3-tagged-nodes-0-3'

  const NO_PAIRS: readonly Edge[] = []

  const session = SessionId.make('ses_corpus')

  const recordedPageDoor = (bytes: Uint8Array): PageDoor => ({
    byId: () =>
      Effect.succeed({
        id: PAGE.tab,
        url: `https://app.test${ROUTE}`,
        title: 'Corpus',
        focused: true,
        visible: true,
      }),
    operate: () =>
      Effect.succeed({image: Buffer.from(bytes).toString('base64'), scale: SCALE, devicePixelRatio: SCALE}),
  })

  const looked = (directory: string, page: Uint8Array) =>
    Effect.gen(function* lookAtTheRegion() {
      const sides = yield* Effect.promise(() => loadPageSides('chal1-figma3'))
      return yield* readPixels({
        session,
        page: PAGE,
        design: DESIGN,
        region: RegionSchema.parse({model: 'fom', key: DESIGN.node}),
        target: TARGET,
        dom: sides.dom,
        revision: '1',
        pairs: NO_PAIRS,
        tolerances: MEASURED_TOLERANCES,
        deadline: SHOT_DEADLINE,
      })
    }).pipe(
      Effect.provideService(PageShots, pageShots(recordedPageDoor(page))),
      Effect.provideService(DesignSource, corpusDesignSource),
      Effect.provide(
        imageStoreLayer(join(directory, 'store')).pipe(
          Layer.provideMerge(storeDbLayer(join(directory, 'store'))),
          Layer.provideMerge(NodeFileSystem.layer),
        ),
      ),
      Effect.scoped,
      Effect.orDie,
    )

  it('reports no departure when the shorter page region carries the design node own recorded pixels, and a departure inside the shared region when it carries the page own, naming on both runs the region compared and the band of the design that fell outside it', async () => {
    const asTheDesignRenders = await loadRecordedShotShortened({name: RECORDED_DESIGN, height: SHOT_HEIGHT})
    const asThePageRenders = await loadRecordedShotShortened({name: RECORDED_PAGE, height: SHOT_HEIGHT})

    const baseline = await Effect.runPromise(looked(tempDir('design-thesis-pixels-baseline-'), asTheDesignRenders))
    const deviated = await Effect.runPromise(looked(tempDir('design-thesis-pixels-deviated-'), asThePageRenders))

    const compared = {
      region: {x: 0, y: 0, w: RECORDED_SIDE, h: SHOT_HEIGHT},
      outside: {page: NONE, design: RECORDED_SIDE * (RECORDED_SIDE - SHOT_HEIGHT)},
    }
    expect(
      baseline.compared,
      'a page region and a design node of different heights are compared over the region they share, and the answer says how much of the design lay outside it',
    ).toEqual(compared)
    expect(deviated.compared).toEqual(compared)

    expect(
      [...baseline.differences, ...baseline.unattributed],
      'two recordings of the same design node depart nowhere over the region they share',
    ).toEqual([])

    const departures = [...deviated.differences, ...deviated.unattributed]
    expect(departures, 'the page recording departs from the design recording inside the region they share').not.toEqual(
      [],
    )
    expect(departures.reduce((total, one) => total + one.box.w * one.box.h, NONE)).toBeGreaterThanOrEqual(PATCH)
    expect(
      departures.filter(
        (one) =>
          one.box.x < NONE ||
          one.box.y < NONE ||
          one.box.x + one.box.w > compared.region.w ||
          one.box.y + one.box.h > compared.region.h,
      ),
      'no departure is reported outside the region the answer says was compared',
    ).toEqual([])
  })
})
