import {Buffer} from 'node:buffer'
import {join} from 'node:path'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {SessionId} from '@conciv/protocol/schema/session-id'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {readPixels} from '../../src/check/pixels.js'
import type {Escape} from '../../src/hints/escape.js'
import type {Hint} from '../../src/hints/hint.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import {MEASURED_TOLERANCES, PAGE_WIDTHS} from '../../src/pairing/tolerances.js'
import {DesignSource} from '../../src/services/design-source.js'
import {PageShots} from '../../src/services/page-shots.js'
import {pageShots, type PageDoor} from '../../src/shots/page-shots.js'
import {imageStoreLayer} from '../../src/store/images.js'
import {storeDbLayer} from '../../src/store/mapping-store.js'
import {RegionSchema, type DesignRef, type Region} from '../../src/tools/schemas.js'
import {corpusDesignSource} from '../utils/corpus/design-source.js'
import {heldToTheRatchet} from '../utils/grade/ratchet.js'
import {loadRecordedShotShortened} from '../utils/corpus/corpus.js'
import {AS_IT_WAS_RECORDED, pageWhoseRegionIs, SHOT_DEADLINE} from '../utils/shots.js'
import {
  AGREEING_RADIUS,
  baselineDesign,
  CHANNEL_DIALECTS,
  CHANNELS,
  deviatedPage,
  formatRun,
  movedBetween,
  narrowed,
  PAINTS_ITS_BACKGROUND,
  printRecord,
  spokenDialect,
  sweepDesign,
  testRun,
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

  const THE_FRAME_ALREADY_PAINTS = 'rgb(8, 16, 40)'

  const paintedNearer = (parent: string): Deviation => ({
    restyle: {
      key: parent,
      styles: [{property: 'background-color', value: THE_FRAME_ALREADY_PAINTS}],
      moves: 'none',
      by: 0,
    },
  })

  const DEPARTING_RADIUS = '32px'

  const reshaped = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'border-radius', value: DEPARTING_RADIUS}], moves: 'none', by: 0},
  })

  const STATED_SHADOW = 'rgb(1, 5, 17) 0px 8px 28px 0px'

  const DEPARTING_SHADOW = 'rgb(1, 5, 17) 0px 8px 40px 0px'

  const recast = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: 'box-shadow', value: DEPARTING_SHADOW}], moves: 'none', by: 0},
  })

  const NO_GROUND: readonly Styling[] = []

  const grounds: Readonly<Record<Channel, readonly Styling[]>> = {
    retext: NO_GROUND,
    'fixed size': NO_GROUND,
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
    radius: [{property: 'border-radius', value: AGREEING_RADIUS}],
    effect: [{property: 'box-shadow', value: STATED_SHADOW}],
    'painted-by': NO_GROUND,
  }

  const deviations: Readonly<Record<Channel, (page: string, parents: Readonly<Record<string, string>>) => Deviation>> =
    {
      retext,
      'fixed size': narrowed,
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
      radius: reshaped,
      effect: recast,
      'painted-by': (page, parents) => paintedNearer(parents[page] ?? ''),
    }

  const mints: Readonly<Record<Channel, string>> = {
    retext: BEYOND_BASELINE,
    'fixed size': BEYOND_BASELINE,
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
    radius: BEYOND_BASELINE,
    effect: BEYOND_BASELINE,
    'painted-by': BEYOND_BASELINE,
  }

  const CARRIES_ITS_PAINT_FROM_ABOVE: Finding['verdict'] = 'advisory'

  const asks: Readonly<Record<Channel, Finding['verdict']>> = {
    retext: DEPARTS,
    'fixed size': DEPARTS,
    padding: DEPARTS,
    gap: DEPARTS,
    'font size': DEPARTS,
    fill: DEPARTS,
    control: DEPARTS,
    flow: DEPARTS,
    reflow: DEPARTS,
    paint: DEPARTS,
    align: DEPARTS,
    media: DEPARTS,
    bleed: DEPARTS,
    stroke: DEPARTS,
    radius: DEPARTS,
    effect: DEPARTS,
    'painted-by': CARRIES_ITS_PAINT_FROM_ABOVE,
  }

  const proves: Readonly<Record<Channel, Hint['kind']>> = {
    retext: 'text',
    'fixed size': 'size',
    padding: 'pad',
    gap: 'gap',
    'font size': 'type',
    fill: 'fill',
    control: 'control',
    flow: 'flow',
    reflow: 'reflow',
    paint: 'paint',
    align: 'align',
    media: 'media',
    bleed: 'bleed',
    stroke: 'stroke',
    radius: 'radius',
    effect: 'effect',
    'painted-by': 'painted-by',
  }

  const ESCAPES_INSTEAD: Readonly<Partial<Record<Channel, string>>> = {
    gap: 'a gap whose token the reader scores advisory rather than violated, which is a verdict to settle before a dialect is written for it',
    fill: 'a colour, while the fill kind is about the share a node grows to along its parent flow, so as wired this channel can never move it',
  }

  const provenBy = (channel: Channel): Hint['kind'] =>
    ESCAPES_INSTEAD[channel] === undefined ? proves[channel] : 'escape'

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
        'radius',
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
      channels: ['stroke', 'effect', 'painted-by', 'fixed size'],
    },
  ]

  const SWEPT_ONE_CHANNEL_AT_A_TIME = 'figma4-tagged-nodes at /chal1-figma4'

  type Sweep = {
    readonly target: Proving
    readonly channels: readonly Channel[]
  }

  const SWEEPS: readonly Sweep[] = TARGETS.flatMap((target) =>
    target.named === SWEPT_ONE_CHANNEL_AT_A_TIME
      ? target.channels.map((channel) => ({target, channels: [channel]}))
      : [{target, channels: target.channels}],
  )

  const readOutside = (record: RunRecord): readonly string[] =>
    (record.touched?.outside ?? []).map((move) => `${move.page} ${move.kind}`)

  const namesPage = (move: Move, page: string): boolean => move.page === page || move.node === page

  const movedAt = (record: RunRecord, baseline: RunRecord, page: string): readonly string[] =>
    movedBetween(baseline, record)
      .filter((move) => namesPage(move, page))
      .map((move) => `${move.kind} ${move.before ?? 'none'} -> ${move.after ?? 'none'}`)

  const kindsMovedAt = (record: RunRecord, baseline: RunRecord, page: string): readonly Hint['kind'][] =>
    movedBetween(baseline, record)
      .filter((move) => namesPage(move, page))
      .map((move) => move.kind)

  const misreadAt = (input: {
    readonly record: RunRecord
    readonly baseline: RunRecord
    readonly page: string
    readonly asked: Finding['verdict']
  }): readonly string[] =>
    movedBetween(input.baseline, input.record)
      .filter((move) => namesPage(move, input.page) && move.verdict !== input.asked)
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
    expect(
      TARGETS.flatMap((target) => target.channels).toSorted(),
      'every channel is proved on one target or another, and none is dropped from both',
    ).toEqual([...CHANNELS].toSorted())
  })

  for (const {target, channels} of SWEEPS)
    it(`settles ${target.named} as its own baseline, then reports for a ${channels.join(', a ')} whether the finding at the node that moved moved with it, and nothing moved outside the subtree the deviation touched`, async () => {
      const run = testRun({route: target.route, design: target.design, channels})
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
      ).toEqual(channels)

      departsNowhere('baseline', baseline)

      const proving = baseline.targets.map((one) => {
        const page = one.page ?? ''
        const deviation = deviations[one.channel](page, baseline.parents)
        return {
          page,
          touches: deviatedPage(deviation),
          asked: asks[one.channel],
          proven: provenBy(one.channel),
          escaping: ESCAPES_INSTEAD[one.channel] ?? null,
          scenario: {
            named: one.channel,
            ground: grounds[one.channel],
            deviation,
            departs: asks[one.channel],
            dialect: CHANNEL_DIALECTS[one.channel],
          } satisfies Scenario,
        }
      })
      const differentials = await sweepDesign({
        project: PROJECT,
        directory: tempDir('design-thesis-deviated-'),
        run,
        scenarios: proving.map((one) => one.scenario),
        keep: printRecord,
      })

      for (const {named, baseline: held, deviated} of differentials) {
        const proven = proving.find((one) => one.scenario.named === named)
        const page = proven?.page ?? ''
        const asked = proven?.asked ?? DEPARTS
        expect.soft(held.revision, `${named} did not settle its own baseline first`).toBe('1')
        departsNowhere(`${named} baseline`, held)
        const recorded = deviated.touched?.page ?? null
        const wanted = proven?.touches ?? null
        expect.soft(recorded, `${named}: recorded no touched subtree, so the scenario deviated nothing`).not.toBeNull()
        expect
          .soft(
            recorded,
            `${named}: touched page ${recorded ?? 'none'} is not the page ${wanted ?? 'none'} it deviates`,
          )
          .toBe(wanted)
        expect.soft(movedAt(deviated, held, page), `${named} is blind at ${page}`).not.toEqual([])
        const kinds = kindsMovedAt(deviated, held, page)
        expect
          .soft(
            kinds,
            `${named}: nothing of kind ${proven?.proven ?? 'unnamed'} moved at ${page}, which moved ${kinds.join(' ') || 'nothing'}; ${proven?.escaping === null || proven?.escaping === undefined ? `the channel is named for ${proves[named as Channel]} and must move it, not a neighbour\u2019s kind` : `this channel deviates ${proven.escaping}, so it answers with an escape and ${proves[named as Channel]} itself stays unproven`}`,
          )
          .toContain(proven?.proven ?? 'unnamed')
        const misread = misreadAt({record: deviated, baseline: held, page, asked})
        expect
          .soft(
            misread,
            `${named}: the deviated node reports ${misread.join(' ') || `nothing but ${asked}`} rather than ${asked}`,
          )
          .toEqual([])
        expect
          .soft(readOutside(deviated), `${named} moved a finding outside the subtree rooted at ${wanted ?? 'nothing'}`)
          .toEqual([])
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

  const BRACKETED: Dialect = spokenDialect({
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
    authored: () => null,
  })

  const RAW: Dialect = spokenDialect({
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
    authored: () => STATED_GAP,
  })

  it('reads a bracket utility as the amount a gap names, and states a token whose authored form is a raw length as unexpressible while the rest of the answer stands', async () => {
    const run = testRun({route: '/chal1-figma3', design: {file: 'figma3-tagged-nodes', node: '0:1'}, channels: [GAP]})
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

  const SHOT_LEVEL = 'shot'

  const TWICE = 2

  const ROUTE = '/chal1-figma3'

  const DESIGN: DesignRef = {file: 'figma3-tagged-nodes', node: '0:3'}

  const PAGE = {route: ROUTE, tab: BrowserTab.shape.id.parse('tab_9535e222-f724-48ac-8009-4c90c14ac2ed')}

  const TARGET = {model: 'dom', key: '1'} as const

  const RECORDED_PAGE = 'chal1-figma3-1'

  const RECORDED_DESIGN = 'figma3-tagged-nodes-0-3'

  const STATED = RECORDED_SIDE

  const DRAWN_TWICE_AS_WIDE = RECORDED_SIDE * TWICE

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

  const looked = (directory: string, page: Uint8Array, statedWidth: number = STATED) =>
    Effect.gen(function* lookAtTheRegion() {
      return yield* readPixels({
        session,
        page: PAGE,
        design: DESIGN,
        region: RegionSchema.parse({model: 'fom', key: DESIGN.node}),
        statedWidth,
        target: TARGET,
        fom: null,
        dom: pageWhoseRegionIs(TARGET.key, {x: 0, y: 0, w: RECORDED_SIDE, h: SHOT_HEIGHT}),
        laidOutAt: RECORDED_SIDE,
        put: AS_IT_WAS_RECORDED,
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
      scale: SCALE,
    }
    expect(
      baseline.compared,
      'a page region and a design node of different heights are compared over the region they share, and the answer says how much of the design lay outside it',
    ).toEqual({
      ...compared,
      differing: NONE,
      text: {left: 'unread', reason: expect.stringContaining('the design side of this region was not read here')},
    })
    expect(deviated.compared).toMatchObject(compared)
    expect(deviated.compared?.differing).toBeGreaterThanOrEqual(PATCH)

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

  it('states the two pictures unread, naming the width the page renders the region at against the width the frame states, when the two pictures cannot be put on one grid, and compares again over the shared region as soon as they can', async () => {
    const asThePageRenders = await loadRecordedShotShortened({name: RECORDED_PAGE, height: SHOT_HEIGHT})

    const refused = await Effect.runPromise(
      looked(tempDir('design-thesis-pixels-scaled-'), asThePageRenders, DRAWN_TWICE_AS_WIDE),
    )

    expect(
      refused.compared,
      'two pictures at different scales share no pixel, so the answer states no region rather than the intersection of their sizes',
    ).toBeNull()
    expect([...refused.differences, ...refused.unattributed]).toEqual([])
    expect(refused.unread.map((one) => one.level)).toEqual([SHOT_LEVEL])
    expect(
      refused.unread.map((one) => one.reason),
      'a page rendered at another width than the frame states is another layout, and the pass says that before it says anything about scale, because no scale reconciles two layouts',
    ).toEqual([expect.stringContaining('wide, so the two pictures are of two layouts')])

    const compared = await Effect.runPromise(looked(tempDir('design-thesis-pixels-at-one-scale-'), asThePageRenders))

    expect(
      compared.compared,
      'the same page shot against the same design picture, now at one scale, is compared over the region the two share',
    ).toMatchObject({
      region: {x: 0, y: 0, w: RECORDED_SIDE, h: SHOT_HEIGHT},
      outside: {page: NONE, design: RECORDED_SIDE * (RECORDED_SIDE - SHOT_HEIGHT)},
      scale: SCALE,
    })
    expect(compared.unread, 'a comparison that was made states nothing unread').toEqual([])
  })
})

describe('a colour the project cannot express is reported against the colour the page renders, and the remedy names the token the page already has rather than the value the design states', () => {
  const PROJECT = '/repo'

  const NO_CHANNELS: readonly Channel[] = []

  const DEPARTS: Finding['verdict'] = 'violated'

  const PAINTS = 'background-color'

  const RENDERED = '#05c168'

  const SURFACE = '--surface'

  const UNRELATED = '--ink'

  const NAMED_BY_THE_PROJECT = 'the page renders a colour the project names'

  const NAMED_BY_NEITHER = 'the page renders a colour the project names no token for'

  const repainted = (page: string): Deviation => ({
    restyle: {key: page, styles: [{property: PAINTS, value: RENDERED}], moves: 'none', by: 0},
  })

  const speaking = (name: string, value: string): Dialect =>
    spokenDialect({
      tokens: [
        {
          name,
          value,
          scheme: 'any',
          condition: '',
          roles: ['color'],
          source: 'the case that proves a colour departure names what the page renders',
          from: 'parsed',
        },
      ],
      utilities: [],
    })

  it('names what the page renders beside what the design states, calls the design the suspect side where the project names the page colour and not the design one, and leaves which side is wrong unestablished where it names neither', async () => {
    const run = {
      route: '/chal1-figma3',
      design: {file: 'figma3-tagged-nodes', node: '0:1'} as DesignRef,
      by: 'test' as const,
      channels: NO_CHANNELS,
      selectors: [PAINTS_ITS_BACKGROUND],
    }
    const found = await baselineDesign({
      project: PROJECT,
      directory: tempDir('design-suspect-target-'),
      run,
    })
    printRecord('suspect target', found)
    const target = found.found.find((one) => one.named === PAINTS_ITS_BACKGROUND.named)
    const page = target?.page ?? ''
    expect(page, `no node of this design ${PAINTS_ITS_BACKGROUND.named}, so there is nothing to repaint`).not.toBe('')

    const scenarios: readonly Scenario[] = [
      {
        named: NAMED_BY_THE_PROJECT,
        ground: [],
        deviation: repainted(page),
        departs: DEPARTS,
        dialect: speaking(SURFACE, RENDERED),
      },
      {
        named: NAMED_BY_NEITHER,
        ground: [],
        deviation: repainted(page),
        departs: DEPARTS,
        dialect: speaking(UNRELATED, '#000000'),
      },
    ]
    const differentials = await sweepDesign({
      project: PROJECT,
      directory: tempDir('design-suspect-'),
      run,
      scenarios,
      keep: printRecord,
    })

    const escapedIn = (named: string): Escape => {
      const deviated = differentials.find((one) => one.named === named)?.deviated
      if (deviated === undefined) throw new Error(`no run for ${named}`)
      const [escape] = deviated.departures.flatMap((departure) =>
        departure.hint.kind === 'escape' &&
        departure.hint.property === PAINTS &&
        departure.design.key === (target?.design ?? '')
          ? [departure.hint]
          : [],
      )
      if (escape === undefined)
        throw new Error(`${named} reported no colour escape at ${target?.design ?? 'no design'}`)
      return escape
    }

    const suspected = escapedIn(NAMED_BY_THE_PROJECT)
    expect(
      suspected.departure?.renders ?? null,
      'a colour departure names the value the page renders, because a remedy written from the design alone cannot say which side is wrong',
    ).toBe(RENDERED)
    expect(
      suspected.departure?.suspect ?? null,
      'a design colour no token names against a page colour one does name is a design the project cannot express, so the design is the suspect side',
    ).toBe('design')
    expect(
      suspected.why,
      'the token the page already renders is named, because the departure is between it and what the design states',
    ).toContain(SURFACE)
    expect(
      suspected.why,
      'and the remedy names the step that closes it on the project side, rather than leaving the property where it is until somebody checks the design',
    ).toContain('so the step that states')

    const undecided = escapedIn(NAMED_BY_NEITHER)
    expect(undecided.departure?.renders ?? null, 'the same departure names the same page value').toBe(RENDERED)
    expect(
      undecided.departure?.suspect ?? null,
      'where the project names a token for neither colour the two depart and which of them is wrong is not established',
    ).toBe('undecided')
    expect(undecided.why, 'and the answer says so rather than picking a side by default').toContain(
      'which of them is wrong is not established here',
    )
  })
})

describe('a run says what it read before it says anything about the page, so a region the design does not hold is told apart from one the page pairs to nothing under', () => {
  const PROJECT = '/repo'

  const ROUTE = '/chal1-figma3'

  const DESIGN: DesignRef = {file: 'figma3-tagged-nodes', node: '0:1'}

  const NO_CHANNEL: readonly Channel[] = []

  const READ_THE_DESIGN = 'design_get'

  const NO_NODE_OF_THE_DESIGN = '0:1'

  const UNPLACED_BORDER = '0:27'

  const HELD_BY_THE_UNPLACED_BORDER = '1 design nodes'

  const read = (named: string, region: Region | undefined): Promise<RunRecord> =>
    baselineDesign({
      project: PROJECT,
      directory: tempDir(`design-setup-${named}-`),
      run: {route: ROUTE, design: DESIGN, by: 'test', channels: NO_CHANNEL, region},
    })

  it('states the key where the region names no node of the design that was read, states the page where the region holds design nodes the page pairs to none of, states nothing where the page pairs, and reads no hint of the page in either silence', async () => {
    const whole = await read('whole', undefined)
    printRecord('the region the design root names', whole)
    const unheld = await read('unheld', RegionSchema.parse({model: 'fom', key: NO_NODE_OF_THE_DESIGN}))
    printRecord('a region the design does not hold', unheld)
    const unpaired = await read('unpaired', RegionSchema.parse({model: 'fom', key: UNPLACED_BORDER}))
    printRecord('a region the page pairs to nothing under', unpaired)

    expect(
      whole.setup,
      'a region the page pairs under needs nothing said about the run, so the answer states no setup at all',
    ).toEqual([])
    expect(whole.findings, 'and it reports what it read of the page').not.toHaveLength(0)

    expect(
      unheld.setup.map((said) => `${said.need} before ${said.run}`),
      'a region naming no node of the design that was read is a key the run could not use, and it says so before it says anything else',
    ).toEqual([`key before ${READ_THE_DESIGN}`])
    expect(
      unheld.setup.every((said) => said.why.includes(NO_NODE_OF_THE_DESIGN)),
      'and it names the region it was given, so a reader can tell which key went unused',
    ).toBe(true)

    expect(
      unpaired.setup.map((said) => `${said.need} before ${said.run}`),
      'a region the design holds and the page pairs to none of is a page that was never looked at under it',
    ).toEqual([`page before ${READ_THE_DESIGN}`])
    expect(
      unpaired.setup.every(
        (said) => said.why.includes(UNPLACED_BORDER) && said.why.includes(HELD_BY_THE_UNPLACED_BORDER),
      ),
      'and it says how many design nodes the region held, so the silence is told apart from a region that holds nothing',
    ).toBe(true)

    expect(
      [unheld.findings.length, unpaired.findings.length],
      'the silence that follows a setup says nothing about the page, so neither run reports a finding of it',
    ).toEqual([0, 0])
    expect(
      [Object.keys(unheld.hints), Object.keys(unpaired.hints)],
      'and a run that could not read its region carries the setup alone and no hint beside it',
    ).toEqual([['setup'], ['setup']])
  })
})

describe('the thesis holds only where the machinery is consistent and the answer is useful to the degree a person measured, so the suite states both halves', () => {
  it('asks design_get and design_check for the four graded pairs, compares the two pictures of each at one scale so a finding carries the three crops, and holds what they answer to the bar the ratchet records, which only ever tightens', async () => {
    const held = await Effect.runPromise(heldToTheRatchet(() => tempDir('design-thesis-graded-')))

    expect(
      held.unsettled,
      'the channels above prove the machinery against deviations this file chose, and this holds the same tools to the pairs a person judged, so every one of them must settle',
    ).toEqual([])
    expect(
      held.uncompared,
      'the recorded design export of each pair covers the frame at the width that frame states and the recorded page picture is at that width too, so every pair is comparable and a pair that reports no comparison is a recording that stopped matching the frame',
    ).toEqual([])
    expect(
      held.sided,
      'a finding falls back to the two sides apart only where the two pictures cannot be put on one grid, which none of these four can be',
    ).toBe(0)
    expect(
      held.pictured > 0,
      `a reader of a graded finding opens the page crop, the design crop and the difference between them, and ${String(held.pictured)} findings carry all three`,
    ).toBe(true)
    expect(held.moved, held.reads).toEqual([])
  })
})
