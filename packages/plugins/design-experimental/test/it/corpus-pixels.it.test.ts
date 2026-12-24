import {Buffer} from 'node:buffer'
import {join} from 'node:path'
import {SessionId} from '@conciv/protocol/schema/session-id'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {readPixels} from '../../src/check/pixels.js'
import type {Edge} from '../../src/model/edge.js'
import type {Box} from '../../src/model/geometry.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {edgeStanding, reviveMapping, type Mapping} from '../../src/model/mapping.js'
import type {RunFacts} from '../../src/model/run.js'
import type {SeenNode} from '../../src/store/seen.js'
import {writePng} from '../../src/raster/raster.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {DesignSource} from '../../src/services/design-source.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {PageShots} from '../../src/services/page-shots.js'
import {imageStoreLayer} from '../../src/store/images.js'
import {celLayer} from '../../src/store/cel.js'
import {mappingStoreLayer, storeDbLayer} from '../../src/store/mapping-store.js'
import {RegionSchema} from '../../src/tools/schemas.js'
import {CORPUS_DOOR, corpusDesignSource} from '../utils/corpus/design-source.js'
import {loadRecordedShot} from '../utils/corpus/corpus.js'
import {pageShots, type PageDoor} from '../../src/shots/page-shots.js'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {AS_IT_WAS_RECORDED, designWhoseRegionIs, pageWhoseRegionIs, SHOT_DEADLINE} from '../utils/shots.js'

describe('the image pass, with the design side read through the corpus door', () => {
  const SCALE = 1

  const DESIGN = {file: 'figma3-tagged-nodes', node: '0:3'}

  const PAGE = {route: '/chal1-figma3', tab: BrowserTab.shape.id.parse('tab_9535e222-f724-48ac-8009-4c90c14ac2ed')}

  const TARGET = {model: 'dom', key: '1'} as const

  const RECORDED_PAGE = 'chal1-figma3-1'

  const SIDE = 8

  const STATED = SIDE

  const PATCH = 4

  const session = SessionId.make('ses_corpus')

  const openCorpusTab = () =>
    Effect.succeed({
      id: PAGE.tab,
      url: `https://app.test${PAGE.route}`,
      title: 'Corpus',
      focused: true,
      visible: true,
    })

  const recordedPageDoor = (bytes: Uint8Array): PageDoor => ({
    byId: openCorpusTab,
    operate: () =>
      Effect.succeed({image: Buffer.from(bytes).toString('base64'), scale: SCALE, devicePixelRatio: SCALE}),
  })

  const looked = (directory: string, page: Uint8Array) =>
    Effect.gen(function* () {
      const dom = pageWhoseRegionIs(TARGET.key, {x: 0, y: 0, w: SIDE, h: SIDE})
      return yield* readPixels({
        session,
        page: PAGE,
        design: DESIGN,
        region: RegionSchema.parse({model: 'fom', key: DESIGN.node}),
        statedWidth: STATED,
        target: {model: 'dom', key: TARGET.key},
        fom: null,
        dom,
        laidOutAt: SIDE,
        put: AS_IT_WAS_RECORDED,
        revision: '1',
        pairs: [],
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

  it('answers the picture the corpus recorded for a design node, at the scale it was recorded at', async () => {
    const pictured = await Effect.runPromise(
      corpusDesignSource.shoot({ref: DESIGN, scale: SCALE, statedWidth: STATED, deadline: SHOT_DEADLINE}),
    )

    expect(pictured).toMatchObject({shot: {width: SIDE, height: SIDE, scale: SCALE}})
  })

  it('states the corpus door unreached, by name, for a design node it recorded no picture of', async () => {
    const refused = await Effect.runPromise(
      corpusDesignSource.shoot({
        ref: {...DESIGN, node: '0:999'},
        scale: SCALE,
        statedWidth: STATED,
        deadline: SHOT_DEADLINE,
      }),
    )

    expect(refused).toMatchObject({unreached: {door: CORPUS_DOOR}})
  })

  it('compares the recorded page region with the recorded design node, and stands by the comparison with neither digest stated when no run of this store can hold the pictures', async () => {
    const page = await loadRecordedShot(RECORDED_PAGE)
    const seen = await Effect.runPromise(looked(tempDir('design-corpus-pixels-'), page))

    expect(seen.page, 'this store names no run, so there is nothing for an asset to belong to').toBeNull()
    expect(seen.design).toBeNull()
    expect(
      seen.unread,
      'keeping a picture is a side effect of the comparison, so failing to keep one retracts nothing the comparison established',
    ).toEqual([])
    expect(
      seen.compared,
      'the two recordings are the same size, so the whole of each was compared and nothing of either fell outside',
    ).toMatchObject({region: {x: 0, y: 0, w: SIDE, h: SIDE}, outside: {page: 0, design: 0}, scale: SCALE})
    expect(
      seen.compared?.differing,
      'the answer carries how many of the pixels it compared differ, not merely that it compared some',
    ).toBeGreaterThanOrEqual(PATCH)
    expect(
      seen.compared?.text,
      'no design tree reached this pass, so the comparison says it does not know which of its pixels text covers rather than reporting that none of them do',
    ).toMatchObject({left: 'unread'})
    expect(
      seen.pairs.every((one) => one.excluded === null),
      'a pair of a comparison that could not read where text sits says so, rather than stating that nothing was left out of it',
    ).toBe(true)
    expect([...seen.differences, ...seen.unattributed].length, 'the comparison still happened').toBeGreaterThan(0)
    expect(
      [...seen.differences, ...seen.unattributed].reduce((total, one) => total + one.box.w * one.box.h, 0),
    ).toBeGreaterThanOrEqual(PATCH)
  })
})

describe('the page comes down to the scale the design door exported at, rather than the design being pushed up to the scale of the page', () => {
  const STATED_WIDE = 16

  const CEILING = 8

  const AT_THE_CEILING = CEILING / STATED_WIDE

  const ONE_TO_ONE = 1

  const BYTES_PER_PIXEL = 4

  const OPAQUE = 255

  const BLACK = 0

  const HALF = 2

  const NONE = 0

  const SHOT_LEVEL = 'shot'

  const AGREEING_SHARE = 0.05

  const DEPARTING_SHARE = 0.25

  const TWICE = 2

  const ROUTE = '/chal1-figma3'

  const DESIGN = {file: 'figma3-tagged-nodes', node: '0:3'}

  const PAGE = {route: ROUTE, tab: BrowserTab.shape.id.parse('tab_9535e222-f724-48ac-8009-4c90c14ac2ed')}

  const TARGET = {model: 'dom', key: '1'} as const

  const PAIRED: readonly Edge[] = [
    {
      kind: 'fom-dom',
      left: {model: 'fom', key: DESIGN.node},
      right: TARGET,
      relation: 'equivalent',
      reason: {by: 'vote', ballots: []},
      confidence: 0.9,
      margin: 0.5,
      pinned: false,
      moved: null,
    },
  ]

  const session = SessionId.make('ses_corpus')

  const PROJECT = '/repo'

  const STORED = {route: ROUTE, design: {file: DESIGN.file, node: DESIGN.node}}

  const seen = (model: SeenNode['model'], key: string): SeenNode => ({
    model,
    key,
    parentKey: null,
    name: key,
    box: {x: 0, y: 0, w: 10, h: 10},
    text: null,
    fingerprint: null,
    appearance: null,
    unitKey: null,
  })

  const RUN: RunFacts = {
    strategies: {
      nearness: 'normalized-gaussian-wasserstein',
      assignment: 'jonker-volgenant',
      text: 'blind',
      structure: 'flat-assignment',
      naming: 'scored-label',
    },
    tolerances: MEASURED_TOLERANCES,
    band: MEASURED_BAND,
    designHash: 'design-hash',
    pageHash: 'page-hash',
    timings: {designMs: 1, measureMs: 2, pairMs: 3, totalMs: 6},
    traceId: 'trace',
    widthProbes: 4,
  }

  const MAPPING: Mapping = reviveMapping({
    edges: [...PAIRED],
    standings: PAIRED.map((edge) => ({at: edgeStanding(edge), standing: {state: 'matched', edge, runs: 1}})),
    revision: 'r1',
    fingerprints: null,
  })

  const painted = (input: {readonly scale: number; readonly block: 'before' | 'after'}): Uint8Array => {
    const side = Math.round(STATED_WIDE * input.scale)
    const data = new Uint8Array(side * side * BYTES_PER_PIXEL).fill(OPAQUE)
    const span = Math.round(side / HALF)
    const from = input.block === 'before' ? NONE : span
    for (let y = from; y < from + span; y += 1)
      for (let x = from; x < from + span; x += 1) {
        const at = (y * side + x) * BYTES_PER_PIXEL
        data[at] = BLACK
        data[at + 1] = BLACK
        data[at + 2] = BLACK
      }
    return writePng({width: side, height: side, data})
  }

  const doorAtItsOwnCeiling = (asked: number[]): DesignSource => ({
    read: corpusDesignSource.read,
    shoot: (input) => {
      asked.push(input.scale)
      const bytes = painted({scale: AT_THE_CEILING, block: 'before'})
      return Effect.succeed({shot: {bytes, width: CEILING, height: CEILING, scale: AT_THE_CEILING}})
    },
  })

  const pageThatRendersAtTheScaleItIsAsked = (input: {
    readonly asked: number[]
    readonly block: 'before' | 'after'
  }): PageDoor => ({
    byId: () =>
      Effect.succeed({
        id: PAGE.tab,
        url: `https://app.test${ROUTE}`,
        title: 'Corpus',
        focused: true,
        visible: true,
      }),
    operate: (operation) => {
      const scale = operation.input.scale ?? ONE_TO_ONE
      input.asked.push(scale)
      return Effect.succeed({
        image: Buffer.from(painted({scale, block: input.block})).toString('base64'),
        scale,
        devicePixelRatio: ONE_TO_ONE,
      })
    },
  })

  const pageThatOnlyRendersOneToOne = (block: 'before' | 'after'): PageDoor => ({
    byId: () =>
      Effect.succeed({
        id: PAGE.tab,
        url: `https://app.test${ROUTE}`,
        title: 'Corpus',
        focused: true,
        visible: true,
      }),
    operate: () =>
      Effect.succeed({
        image: Buffer.from(painted({scale: ONE_TO_ONE, block})).toString('base64'),
        scale: ONE_TO_ONE,
        devicePixelRatio: ONE_TO_ONE,
      }),
  })

  const THE_REGION_ITSELF = (): Tree<FomNode> =>
    designWhoseRegionIs(DESIGN.node, {x: NONE, y: NONE, w: STATED_WIDE, h: STATED_WIDE})

  const looked = (input: {
    readonly directory: string
    readonly block: 'before' | 'after'
    readonly wide: number
    readonly askedOfTheDesign: number[]
    readonly askedOfThePage: number[]
    readonly door?: PageDoor
    readonly fom?: Tree<FomNode>
    readonly dom?: Tree<DomNode>
    readonly pairs?: readonly Edge[]
  }) =>
    Effect.gen(function* lookAtTheRegion() {
      const store = yield* MappingStore
      const revision = yield* store.write({
        ...STORED,
        mapping: MAPPING,
        observation: 'w1280',
        nodes: [seen('fom', DESIGN.node), seen('dom', TARGET.key)],
        run: RUN,
        said: null,
      })
      const looking = yield* readPixels({
        session,
        page: PAGE,
        design: DESIGN,
        region: RegionSchema.parse({model: 'fom', key: DESIGN.node}),
        statedWidth: STATED_WIDE,
        target: TARGET,
        fom: input.fom ?? null,
        dom: input.dom ?? pageWhoseRegionIs(TARGET.key, {x: 0, y: 0, w: input.wide, h: STATED_WIDE}),
        laidOutAt: input.wide,
        put: AS_IT_WAS_RECORDED,
        revision,
        pairs: input.pairs ?? PAIRED,
        tolerances: MEASURED_TOLERANCES,
        deadline: SHOT_DEADLINE,
      })
      const rows = yield* store.assetsWhere({
        ...STORED,
        sort: [
          {field: 'picturedNode', dir: 'asc'},
          {field: 'role', dir: 'asc'},
        ],
      })
      return {
        looked: looking,
        kept: rows.results.map((row) => [row.picturedNode, row.role, row.digest] as const),
        sized: rows.results.map((row) => [row.picturedNode, row.role, row.width, row.height] as const),
      }
    }).pipe(
      Effect.provideService(
        PageShots,
        pageShots(input.door ?? pageThatRendersAtTheScaleItIsAsked({asked: input.askedOfThePage, block: input.block})),
      ),
      Effect.provideService(DesignSource, doorAtItsOwnCeiling(input.askedOfTheDesign)),
      Effect.provide(
        Layer.merge(mappingStoreLayer(PROJECT), imageStoreLayer(join(input.directory, 'store'))).pipe(
          Layer.provideMerge(Layer.merge(storeDbLayer(join(input.directory, 'store')), celLayer)),
          Layer.provideMerge(NodeFileSystem.layer),
        ),
      ),
      Effect.scoped,
      Effect.orDie,
    )

  it('asks the page for its region at the scale the design picture covers its frame at, and compares: a page rendering what the design states differs over a small share of the pixels compared, a page rendering it elsewhere over a large share', async () => {
    const askedOfTheDesign: number[] = []
    const askedOfThePage: number[] = []

    const agreeing = await Effect.runPromise(
      looked({
        directory: tempDir('design-thesis-pixels-down-agreeing-'),
        block: 'before',
        wide: STATED_WIDE,
        askedOfTheDesign,
        askedOfThePage,
        fom: THE_REGION_ITSELF(),
      }),
    )

    expect(
      askedOfTheDesign,
      'the design door is asked for the node at one to one, because the scale it answers at is the ceiling this pass has to work with',
    ).toEqual([ONE_TO_ONE])
    expect(
      askedOfThePage,
      'the page is asked for its region at the scale the design picture covers its frame at, which is the design door coming nowhere up and the page coming all the way down',
    ).toEqual([AT_THE_CEILING])
    expect(
      agreeing.looked.compared,
      'the two pictures are commensurate at the design scale, so the whole of each is compared and the answer says at which scale',
    ).toMatchObject({
      region: {x: 0, y: 0, w: CEILING, h: CEILING},
      outside: {page: NONE, design: NONE},
      scale: AT_THE_CEILING,
    })
    expect(agreeing.looked.unread, 'a comparison that was made states nothing unread').toEqual([])
    expect(
      (agreeing.looked.compared?.differing ?? NONE) / (CEILING * CEILING),
      'a page that renders what the design states differs over a small share of the pixels compared',
    ).toBeLessThanOrEqual(AGREEING_SHARE)
    expect(
      agreeing.looked.pairs,
      'the pair the region was checked through carries its own count, so a reader can tell a pair that was compared and agrees from one that was never compared at all',
    ).toEqual([
      {
        level: SHOT_LEVEL,
        target: TARGET,
        design: {model: 'fom', key: DESIGN.node},
        box: expect.objectContaining({x: 0, y: 0}),
        cut: {
          sides: 'both',
          inPage: expect.objectContaining({x: NONE, y: NONE}),
          inDesign: expect.objectContaining({x: NONE, y: NONE}),
          grew: {grew: 'nothing', reason: expect.any(String)},
        },
        pixels: CEILING * CEILING,
        differing: NONE,
        excluded: NONE,
        pictures: {
          pictured: 'crops',
          page: expect.any(String),
          design: expect.any(String),
          difference: expect.any(String),
          alike: true,
        },
        registered: {
          put: 'measured',
          dx: NONE,
          dy: NONE,
          atZero: expect.any(Number),
          atOffset: expect.any(Number),
        },
      },
    ])
    const agreed = agreeing.looked.pairs[0]?.pictures
    expect(
      agreed?.pictured === 'crops' && agreed.page === agreed.design,
      'a page that renders what the design states crops to the same bytes on both sides, which content addressing keeps as one picture rather than two',
    ).toBe(true)
    expect(
      agreed?.pictured === 'crops' && agreed.alike,
      'the finding says in a word that its two crops are one picture, rather than leaving a reader to compare two digests by eye',
    ).toBe(true)
    expect(
      agreeing.kept,
      'the run keeps the pictures of the whole region it compared, and beside them the crops of the one node a pair was read at, named by that node',
    ).toEqual([
      [null, 'design', expect.any(String)],
      [null, 'difference', expect.any(String)],
      [null, 'page', expect.any(String)],
      [TARGET.key, 'design', expect.any(String)],
      [TARGET.key, 'difference', expect.any(String)],
      [TARGET.key, 'page', expect.any(String)],
    ])

    const departing = await Effect.runPromise(
      looked({
        directory: tempDir('design-thesis-pixels-down-departing-'),
        block: 'after',
        wide: STATED_WIDE,
        askedOfTheDesign: [],
        askedOfThePage: [],
        fom: THE_REGION_ITSELF(),
      }),
    )

    expect(departing.looked.compared).toMatchObject({
      region: {x: 0, y: 0, w: CEILING, h: CEILING},
      outside: {page: NONE, design: NONE},
      scale: AT_THE_CEILING,
    })
    expect(
      (departing.looked.compared?.differing ?? NONE) / (CEILING * CEILING),
      'a page that renders the same block somewhere else differs over a large share of the same pixels, so the number the pass answers means something',
    ).toBeGreaterThanOrEqual(DEPARTING_SHARE)
    const [pair] = departing.looked.pairs
    expect(pair?.pixels, 'the same pair is reported over the same pixels').toBe(CEILING * CEILING)
    expect(
      (pair?.differing ?? NONE) / (pair?.pixels ?? CEILING),
      'a design node and the page node it was paired to that share almost none of their pixels is evidence about the pair itself, carried per pair rather than only per region',
    ).toBeGreaterThanOrEqual(DEPARTING_SHARE)
    const departed = pair?.pictures
    expect(
      departed?.pictured === 'crops' && departed.alike,
      'two crops a reader would open as evidence of a difference are not the same picture here, and the answer says so in the same word it says the opposite with',
    ).toBe(false)
    expect(
      departed?.pictured === 'crops' && departed.page !== departed.design,
      'a page that renders the block elsewhere crops to bytes the design side does not, so the two crops a reader opens are two different pictures',
    ).toBe(true)
    expect(
      departed?.pictured === 'crops' && agreed?.pictured === 'crops' && departed.difference !== agreed.difference,
      'the crop of the difference between the two sides is a picture of this departure, not of the agreement the same node showed when the page rendered what the design states',
    ).toBe(true)
  })

  it('leaves the box of a text node out of what it weighs, on the page side and the design side together, so a page whose only departure sits under type reports none and the answer says how much of itself it left out', async () => {
    const QUARTER_SIDE = STATED_WIDE / HALF

    const IN_THE_DESIGN: Box = {x: NONE, y: NONE, w: QUARTER_SIDE, h: QUARTER_SIDE}

    const IN_THE_PAGE: Box = {x: QUARTER_SIDE, y: QUARTER_SIDE, w: QUARTER_SIDE, h: QUARTER_SIDE}

    const LEFT_OUT_EACH_SIDE = (QUARTER_SIDE * AT_THE_CEILING) ** TWICE

    const written: DomNode = {
      key: 'inner-text',
      fingerprint: null,
      tag: 'p',
      box: IN_THE_PAGE,
      text: 'Starter',
      textBoxes: null,
      rendered: 'Starter',
      marks: [],
      role: null,
      label: null,
      children: [],
    }
    const page: DomNode = {
      ...written,
      key: TARGET.key,
      tag: 'main',
      box: {x: NONE, y: NONE, w: STATED_WIDE, h: STATED_WIDE},
      text: null,
      textBoxes: null,
      rendered: null,
      children: [written],
    }
    const typed: FomNode = {
      key: '0:9',
      fingerprint: null,
      name: 'Headline',
      kind: 'text',
      box: IN_THE_DESIGN,
      clips: null,
      radius: null,
      text: null,
      fills: [],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      variants: {},
      children: [],
    }
    const frame: FomNode = {
      ...typed,
      key: DESIGN.node,
      name: DESIGN.node,
      kind: 'frame',
      box: {x: NONE, y: NONE, w: STATED_WIDE, h: STATED_WIDE},
      children: [typed],
    }

    const masked = await Effect.runPromise(
      looked({
        directory: tempDir('design-thesis-pixels-text-masked-'),
        block: 'after',
        wide: STATED_WIDE,
        askedOfTheDesign: [],
        askedOfThePage: [],
        dom: {root: page, byKey: {[page.key]: page, [written.key]: written}},
        fom: {root: frame, byKey: {[frame.key]: frame, [typed.key]: typed}},
      }),
    )

    expect(
      masked.looked.compared?.differing,
      'the count of the whole frame still counts the whole frame, so the layer a reader is given today does not move',
    ).toBe(LEFT_OUT_EACH_SIDE * TWICE)
    expect(
      masked.looked.compared?.text,
      'the design states type over the block it paints and the page over the block it paints instead, so both boxes are left out and every differing pixel of this pair sat inside one of them',
    ).toEqual({
      left: 'out',
      pixels: LEFT_OUT_EACH_SIDE * TWICE,
      differing: LEFT_OUT_EACH_SIDE * TWICE,
      reason: expect.stringContaining('left out of the comparison'),
    })
    expect(
      masked.looked.pairs[0],
      'the pair carries what was left out of it beside what was weighed in it, so a reader can tell a pair that agrees from one nothing was weighed against',
    ).toMatchObject({
      pixels: CEILING * CEILING - LEFT_OUT_EACH_SIDE * TWICE,
      differing: NONE,
      excluded: LEFT_OUT_EACH_SIDE * TWICE,
    })
    expect(
      [...masked.looked.differences, ...masked.looked.unattributed],
      'the pass reports no difference where every differing pixel sat under type, which is what the type channel settles instead',
    ).toEqual([])
  })

  it('cuts each side at its own box, and says why there is no difference between them, when the page cannot render at the scale the design was exported at', async () => {
    const QUARTER = {x: HALF * HALF, y: HALF * HALF, w: HALF * HALF, h: HALF * HALF}

    const INNER_PAGE = {model: 'dom', key: 'inner'} as const

    const INNER_DESIGN = {model: 'fom', key: '0:4'} as const

    const inside: Edge = {
      kind: 'fom-dom',
      left: INNER_DESIGN,
      right: INNER_PAGE,
      relation: 'equivalent',
      reason: {by: 'vote', ballots: []},
      confidence: 0.9,
      margin: 0.5,
      pinned: false,
      moved: null,
    }

    const sided = (block: 'before' | 'after', directory: string) =>
      looked({
        directory: tempDir(directory),
        block,
        wide: STATED_WIDE,
        askedOfTheDesign: [],
        askedOfThePage: [],
        door: pageThatOnlyRendersOneToOne(block),
        dom: pageWhoseRegionIs(TARGET.key, {x: 0, y: 0, w: STATED_WIDE, h: STATED_WIDE}, [
          {key: INNER_PAGE.key, box: QUARTER},
        ]),
        fom: designWhoseRegionIs(DESIGN.node, {x: 0, y: 0, w: STATED_WIDE, h: STATED_WIDE}, [
          {key: INNER_DESIGN.key, box: QUARTER},
        ]),
        pairs: [...PAIRED, inside],
      })

    const agreeing = await Effect.runPromise(sided('before', 'design-thesis-pixels-sides-agreeing-'))

    expect(
      agreeing.looked.compared,
      'the page answers at one to one and the design picture covers its frame at another scale, so pixel n of one is not pixel n of the other and no comparison is stated',
    ).toBe(null)
    expect(agreeing.looked.pairs, 'a pair carries no pixel counts when no comparison stands behind them').toEqual([])
    expect(
      agreeing.looked.unread,
      'the level a comparison was not made at names the pair it was not made for and says why in both widths',
    ).toEqual([{level: SHOT_LEVEL, at: TARGET, reason: expect.stringContaining('not compared')}])
    expect(
      agreeing.looked.sides[0],
      'the finding carries the two sides it is about cut apart, each at its own box, and the reason they were never compared',
    ).toEqual({
      target: TARGET,
      design: {model: 'fom', key: DESIGN.node},
      box: expect.objectContaining({x: 0, y: 0}),
      grew: {grew: 'nothing', reason: expect.any(String)},
      pictures: {
        pictured: 'sides',
        page: expect.any(String),
        design: expect.any(String),
        reason: expect.stringContaining('not compared'),
      },
    })
    const cut = agreeing.looked.sides[0]?.pictures
    expect(
      cut?.pictured === 'sides' && cut.design === agreeing.looked.design,
      'the design side is cut at the design box in design pixels, so a pair that spans the whole region is the picture of the region itself rather than a rectangle of the page box read into it',
    ).toBe(true)
    const within = agreeing.looked.sides[1]?.pictures
    expect(
      within?.pictured,
      'a pair inside the region is cut at its own box on both sides, where the page box falls outside the design picture altogether and only the design box names a part of it',
    ).toBe('sides')
    expect(
      agreeing.sized.filter(([node]) => node === INNER_PAGE.key),
      'the two sides of that pair are kept under the node they picture, the page side as many pixels as the page box covers in the page picture and the design side as many as the design box covers in the design picture, and no difference is kept because none was made',
    ).toEqual([
      [INNER_PAGE.key, 'design', QUARTER.w * AT_THE_CEILING, QUARTER.h * AT_THE_CEILING],
      [INNER_PAGE.key, 'page', QUARTER.w, QUARTER.h],
    ])

    const departing = await Effect.runPromise(sided('after', 'design-thesis-pixels-sides-departing-'))

    const moved = departing.looked.sides[0]?.pictures
    expect(
      cut?.pictured === 'sides' && moved?.pictured === 'sides' && moved.page !== cut.page,
      'a page that renders the block elsewhere cuts to other bytes, so the page side is a picture of this page and not of a box nobody read',
    ).toBe(true)
    expect(
      cut?.pictured === 'sides' && moved?.pictured === 'sides' && moved.design === cut.design,
      'the design side does not move when the page does, because the two sides are cut from two pictures and only one of them changed',
    ).toBe(true)
  })

  it('keeps the two sides apart, naming both widths and why the page is not at the one the design states, when the page is laid out at another width than the design frame states', async () => {
    const elsewhere = await Effect.runPromise(
      looked({
        directory: tempDir('design-thesis-pixels-another-width-'),
        block: 'before',
        wide: STATED_WIDE * TWICE,
        askedOfTheDesign: [],
        askedOfThePage: [],
      }),
    )

    expect(
      elsewhere.looked.unread,
      'a page laid out at another width than the frame states is another layout, not the same one at another scale, so the reason names both widths and why the page is not at the one the design states',
    ).toEqual([
      {
        level: SHOT_LEVEL,
        at: TARGET,
        reason: expect.stringContaining(
          `states ${String(STATED_WIDE)} wide and the page is laid out ${String(STATED_WIDE * TWICE)} wide`,
        ),
      },
    ])
    expect(
      elsewhere.looked.unread.map((one) => (one.level === SHOT_LEVEL ? one.reason : '')),
      'and the reason ends in why this run never put the page there, rather than asking the reader to do it',
    ).toEqual([expect.stringContaining(AS_IT_WAS_RECORDED.reason)])
    expect(
      elsewhere.looked.compared,
      'two layouts are not one comparison, however alike their pixels happen to look',
    ).toBeNull()
    expect(elsewhere.looked.pairs, 'nothing was compared, so no pair carries a count of its pixels').toEqual([])
    expect(
      elsewhere.looked.sides.map((one) => one.target),
      'the pair is still carried, with its two sides apart rather than compared, so a reader is handed what there is of it instead of nothing',
    ).toEqual([TARGET])
  })
})
