import {Buffer} from 'node:buffer'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {NO_CROP_TO_MEASURE} from '../../src/check/image-levels.js'
import {readPixels} from '../../src/check/pixels.js'
import {picturedAtTheWidthTheDesignStates, type Picture, type PutAtTheWidth} from '../../src/check/picture-width.js'
import type {Edge} from '../../src/model/edge.js'
import type {Box} from '../../src/model/geometry.js'
import type {FomEffect, FomShadow, Measured} from '../../src/model/nodes.js'
import {edgeStanding, reviveMapping, type Mapping} from '../../src/model/mapping.js'
import type {RunFacts} from '../../src/model/run.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {readPng, writePng} from '../../src/raster/raster.js'
import {DesignSource} from '../../src/services/design-source.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {Measurer} from '../../src/services/measurer.js'
import {PageShots} from '../../src/services/page-shots.js'
import {PageWidths} from '../../src/services/page-widths.js'
import {pageShots} from '../../src/shots/page-shots.js'
import {celLayer} from '../../src/store/cel.js'
import {imageStoreLayer} from '../../src/store/images.js'
import {mappingStoreLayer, storeDbLayer} from '../../src/store/mapping-store.js'
import type {SeenNode} from '../../src/store/seen.js'
import {unreadable} from '../../src/measure/reading.js'
import {corpusDesignSource} from '../utils/corpus/design-source.js'
import {RegionSchema} from '../../src/tools/schemas.js'
import {designWhoseRegionIs, pageWhoseRegionIs, SHOT_DEADLINE} from '../utils/shots.js'

describe('a crop names its own side: each side of a pair is cut at the box its own picture states for it', () => {
  const AS_THE_TAB_STANDS = {
    put: 'unasked',
    reason: 'this run pictured the page as the tab stands and never asked it to be put at the width the design states',
  } satisfies PutAtTheWidth

  const SIDE = 64

  const CHANNELS = 4

  const OPAQUE = 255

  const BLACK = 0

  const DARK = 128

  const NONE = 0

  const ONE = 1

  const ROUTE = '/chal1-figma3'

  const DESIGN = {file: 'figma3-tagged-nodes', node: '0:3'}

  const PAGE = {route: ROUTE, tab: BrowserTab.shape.id.parse('tab_9535e222-f724-48ac-8009-4c90c14ac2ed')}

  const TARGET = {model: 'dom', key: '1'} as const

  const DESIGN_ORIGIN = {x: 100, y: 200}

  const PROJECT = '/repo'

  const STORED = {route: ROUTE, design: {file: DESIGN.file, node: DESIGN.node}}

  const RED = 0.299

  const GREEN = 0.587

  const BLUE = 0.114

  const AT_GREEN = 1

  const AT_BLUE = 2

  const AT_ALPHA = 3

  type Placed = {
    readonly key: string
    readonly inPage: Box
    readonly inDesign: Box
    readonly effects?: readonly FomEffect[]
  }

  const PLACED: readonly Placed[] = [
    {key: 'badge', inPage: {x: 10, y: 12, w: 20, h: 10}, inDesign: {x: 10, y: 2, w: 20, h: 10}},
    {key: 'title', inPage: {x: 4, y: 40, w: 30, h: 8}, inDesign: {x: 9, y: 40, w: 30, h: 8}},
    {key: 'price', inPage: {x: 36, y: 20, w: 12, h: 12}, inDesign: {x: 36, y: 20, w: 12, h: 12}},
    {key: 'rule', inPage: {x: 2, y: 54, w: 40, h: 4}, inDesign: {x: 20, y: 50, w: 40, h: 4}},
  ]

  const CAST: FomShadow = {
    layer: 'drop-shadow',
    x: 0,
    y: 2,
    blur: 3,
    spread: 0,
    color: {r: NONE, g: NONE, b: NONE, a: 0.1, token: null},
  }

  const SHADOW_REACH = {top: 1, right: 3, bottom: 5, left: 3}

  const SHADOWED: Placed = {
    key: 'card',
    inPage: {x: 20, y: 20, w: 16, h: 10},
    inDesign: {x: 24, y: 26, w: 16, h: 10},
    effects: [CAST],
  }

  const OFF_THE_EDGE: Placed = {
    key: 'offEdge',
    inPage: {x: 20, y: 24, w: 14, h: 6},
    inDesign: {x: -6, y: 24, w: 14, h: 6},
  }

  const painted = (boxes: readonly Box[]): Uint8Array => {
    const data = new Uint8Array(SIDE * SIDE * CHANNELS).fill(OPAQUE)
    for (const box of boxes)
      for (let y = box.y; y < box.y + box.h; y += ONE)
        for (let x = box.x; x < box.x + box.w; x += ONE) {
          if (x < NONE || y < NONE || x >= SIDE || y >= SIDE) continue
          const outline = x === box.x || y === box.y || x === box.x + box.w - ONE || y === box.y + box.h - ONE
          if (!outline) continue
          const at = (y * SIDE + x) * CHANNELS
          data[at] = BLACK
          data[at + AT_GREEN] = BLACK
          data[at + AT_BLUE] = BLACK
        }
    return writePng({width: SIDE, height: SIDE, data})
  }

  const inkBox = (bytes: Uint8Array): Box | null => {
    const picture = readPng(bytes)
    if (picture === null) return null
    let left = picture.width
    let top = picture.height
    let right = NONE
    let bottom = NONE
    for (let y = NONE; y < picture.height; y += ONE)
      for (let x = NONE; x < picture.width; x += ONE) {
        const at = (y * picture.width + x) * CHANNELS
        const luma =
          RED * (picture.data[at] ?? NONE) +
          GREEN * (picture.data[at + AT_GREEN] ?? NONE) +
          BLUE * (picture.data[at + AT_BLUE] ?? NONE)
        if ((picture.data[at + AT_ALPHA] ?? NONE) === NONE || luma >= DARK) continue
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x + ONE)
        bottom = Math.max(bottom, y + ONE)
      }
    return right <= left || bottom <= top ? null : {x: left, y: top, w: right - left, h: bottom - top}
  }

  const pairedTo = (key: string): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key},
    right: {model: 'dom', key},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    pinned: false,
    moved: null,
  })

  const seen = (model: SeenNode['model'], key: string): SeenNode => ({
    model,
    key,
    parentKey: null,
    name: key,
    box: {x: NONE, y: NONE, w: 10, h: 10},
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

  const inTheDesignPicture = (one: Placed): Box => ({
    x: one.inDesign.x + DESIGN_ORIGIN.x,
    y: one.inDesign.y + DESIGN_ORIGIN.y,
    w: one.inDesign.w,
    h: one.inDesign.h,
  })

  const looked = (input: {readonly directory: string; readonly placed: readonly Placed[]}) =>
    Effect.gen(function* lookAtThePairs() {
      const {placed} = input
      const pairs = placed.map((one) => pairedTo(one.key))
      const mapping: Mapping = reviveMapping({
        edges: [...pairs],
        standings: pairs.map((edge) => ({at: edgeStanding(edge), standing: {state: 'matched', edge, runs: 1}})),
        revision: 'r1',
        fingerprints: null,
      })
      const store = yield* MappingStore
      const revision = yield* store.write({
        ...STORED,
        mapping,
        observation: 'w1280',
        nodes: [seen('dom', TARGET.key), ...placed.flatMap((one) => [seen('fom', one.key), seen('dom', one.key)])],
        run: RUN,
        said: null,
      })
      return yield* readPixels({
        session: SessionId.make('ses_corpus'),
        page: PAGE,
        design: DESIGN,
        region: RegionSchema.parse({model: 'fom', key: DESIGN.node}),
        statedWidth: SIDE,
        target: TARGET,
        fom: designWhoseRegionIs(
          DESIGN.node,
          {...DESIGN_ORIGIN, w: SIDE, h: SIDE},
          placed.map((one) => ({key: one.key, box: inTheDesignPicture(one), effects: one.effects})),
        ),
        dom: pageWhoseRegionIs(
          TARGET.key,
          {x: NONE, y: NONE, w: SIDE, h: SIDE},
          placed.map((one) => ({key: one.key, box: one.inPage})),
        ),
        laidOutAt: SIDE,
        put: AS_THE_TAB_STANDS,
        revision,
        pairs,
        tolerances: MEASURED_TOLERANCES,
        deadline: SHOT_DEADLINE,
      })
    }).pipe(
      Effect.provideService(
        PageShots,
        pageShots({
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
              image: Buffer.from(painted(input.placed.map((one) => one.inPage))).toString('base64'),
              scale: ONE,
              devicePixelRatio: ONE,
            }),
        }),
      ),
      Effect.provideService(DesignSource, {
        read: corpusDesignSource.read,
        shoot: () =>
          Effect.succeed({
            shot: {
              bytes: painted(input.placed.map((one) => one.inDesign)),
              width: SIDE,
              height: SIDE,
              scale: ONE,
            },
          }),
      }),
      Effect.provide(
        Layer.merge(mappingStoreLayer(PROJECT), imageStoreLayer(join(input.directory, 'store'))).pipe(
          Layer.provideMerge(Layer.merge(storeDbLayer(join(input.directory, 'store')), celLayer)),
          Layer.provideMerge(NodeFileSystem.layer),
        ),
      ),
      Effect.scoped,
      Effect.orDie,
    )

  it('crops a pair whose design node sits elsewhere in its own frame to the same element on both sides, which one box over both pictures does not', async () => {
    const directory = tempDir('design-pixels-in-register-')
    const seenPixels = await Effect.runPromise(looked({directory, placed: PLACED}))
    const folder = join(directory, 'store', 'images')
    const held = await Promise.all(
      seenPixels.pairs.map(async (one) => {
        if (one.pictures.pictured !== 'crops') return {key: one.design.key, page: null, design: null}
        return {
          key: one.design.key,
          page: inkBox(await readFile(join(folder, `${one.pictures.page}.png`))),
          design: inkBox(await readFile(join(folder, `${one.pictures.design}.png`))),
        }
      }),
    )

    expect(
      seenPixels.pairs.map((one) => one.design.key),
      'every pair both sides state a box for is read',
    ).toEqual(PLACED.map((one) => one.key))
    expect(
      held.map((one) => [one.key, one.page, one.design]),
      'the ink of the page crop and the ink of the design crop sit at the same place in each, because each side was cut where its own picture states the node',
    ).toEqual(
      PLACED.map((one) => [
        one.key,
        {x: NONE, y: NONE, w: one.inPage.w, h: one.inPage.h},
        {x: NONE, y: NONE, w: one.inPage.w, h: one.inPage.h},
      ]),
    )
  })

  it('answers the two boxes each side of a pair was cut at, the page box in the page picture and the design box in the design picture, rather than the one box the pair names', async () => {
    const seenPixels = await Effect.runPromise(looked({directory: tempDir('design-pixels-cut-'), placed: PLACED}))

    expect(
      seenPixels.pairs.map((one) => [one.design.key, one.cut]),
      'each pair says where its own two crops were taken from, so a reader can tell two boxes from one',
    ).toEqual(
      PLACED.map((one) => [
        one.key,
        {
          sides: 'both',
          inPage: one.inPage,
          inDesign: {x: one.inDesign.x, y: one.inDesign.y, w: one.inPage.w, h: one.inPage.h},
          grew: {grew: 'nothing', reason: expect.any(String)},
        },
      ]),
    )
  })

  it('says its two crops sit on one grid at no offset, and says separately that nothing was measured for a pair that kept no crop', async () => {
    const seenPixels = await Effect.runPromise(
      looked({directory: tempDir('design-pixels-registered-'), placed: [...PLACED, OFF_THE_EDGE]}),
    )
    const onTheGrid = seenPixels.pairs.filter((one) => one.design.key !== OFF_THE_EDGE.key)

    expect(
      onTheGrid.map((one) => ({
        key: one.design.key,
        put: one.registered.put,
        offset: one.registered.put === 'measured' ? [one.registered.dx, one.registered.dy] : null,
      })),
      'each pair cut at its own box on both sides registers with no offset either way, which one box over both pictures does not',
    ).toEqual(PLACED.map((one) => ({key: one.key, put: 'measured', offset: [NONE, NONE]})))
    expect(
      onTheGrid.every((one) => one.registered.put === 'measured' && one.registered.atOffset === one.registered.atZero),
      'no offset inside the window agrees better than none, so the reading is not a tie a reader could mistake for register',
    ).toBe(true)
    const offTheEdge = seenPixels.pairs.find((one) => one.design.key === OFF_THE_EDGE.key)
    expect(offTheEdge?.registered.put, 'a pair that kept no crop measured nothing about where its sides sit').toBe(
      'unread',
    )
    expect(
      offTheEdge?.registered.put === 'unread' ? offTheEdge.registered.reason : '',
      'and says so in its own words, not in the words of the crop it never kept',
    ).toBe(NO_CROP_TO_MEASURE)
  })

  it('cuts a pair whose design states a drop-shadow wide enough to hold it, on both sides, so the crop shows the thing the finding is about', async () => {
    const directory = tempDir('design-pixels-shadow-')
    const seenPixels = await Effect.runPromise(looked({directory, placed: [SHADOWED]}))
    const folder = join(directory, 'store', 'images')
    const shadowed = seenPixels.pairs.find((one) => one.design.key === SHADOWED.key)
    const crops = shadowed?.pictures.pictured === 'crops' ? shadowed.pictures : null
    const readBytes = async (digest: string | undefined): Promise<Uint8Array> =>
      digest === undefined ? new Uint8Array(NONE) : new Uint8Array(await readFile(join(folder, `${digest}.png`)))
    const page = await readBytes(crops?.page)
    const design = await readBytes(crops?.design)
    const readSize = (bytes: Uint8Array): readonly [number, number] | null => {
      const read = readPng(bytes)
      return read === null ? null : [read.width, read.height]
    }
    const inside = {x: SHADOW_REACH.left, y: SHADOW_REACH.top, w: SHADOWED.inPage.w, h: SHADOWED.inPage.h}

    expect(
      shadowed?.cut.sides === 'both' ? shadowed.cut.grew : null,
      'the extent comes from the shadow the design states, two below with a blur of three, which reaches five under the box and three to each side, and from no padding of any kind',
    ).toMatchObject({grew: 'whole', outside: SHADOW_REACH})
    expect(
      readSize(page),
      'the page crop is the box plus that reach, so what the page paints outside its box is in the picture',
    ).toEqual([
      SHADOWED.inPage.w + SHADOW_REACH.left + SHADOW_REACH.right,
      SHADOWED.inPage.h + SHADOW_REACH.top + SHADOW_REACH.bottom,
    ])
    expect(
      readSize(design),
      'and the design crop covers the same region of its own picture, which is what keeps the two in register',
    ).toEqual(readSize(page))
    expect(
      [inkBox(page), inkBox(design)],
      'the box itself sits inside each crop at the reach rather than at its corner, so what paints outside it has room on every side and the two crops still sit on one grid',
    ).toEqual([inside, inside])
  })

  it('keeps no crop of a pair whose design box falls outside the design picture, and says why, rather than keeping two crops a reader cannot set side by side', async () => {
    const seenPixels = await Effect.runPromise(
      looked({directory: tempDir('design-pixels-off-the-edge-'), placed: [...PLACED, OFF_THE_EDGE]}),
    )
    const offTheEdge = seenPixels.pairs.find((one) => one.design.key === OFF_THE_EDGE.key)

    expect(offTheEdge?.pictures.pictured, 'a pair that cannot be cut on one grid keeps neither crop').toBe('unread')
    expect(
      offTheEdge?.pictures.pictured === 'unread' ? offTheEdge.pictures.reason : '',
      'the reason names the box and the picture it falls outside of',
    ).toContain('falls outside')
    expect(
      seenPixels.pairs.filter((one) => one.pictures.pictured === 'crops').map((one) => one.design.key),
      'the pairs that can be cut at two boxes are kept as before',
    ).toEqual(PLACED.map((one) => one.key))
  })

  it('puts the page at the width the design frame states before it pictures it, so the two crops of the region sit on one grid, where the page as the tab happens to stand is not compared at all, and a page read in a mirror at every width and never itself is put there too rather than refused for having no reading of its own', async () => {
    const TAB_WIDE = 96

    const AT_THE_TAB: Placed = {
      key: 'band',
      inPage: {x: 40, y: 20, w: 20, h: 10},
      inDesign: {x: 14, y: 20, w: 20, h: 10},
    }

    const AT_THE_FRAME: Placed = {
      key: 'band',
      inPage: {x: 14, y: 20, w: 20, h: 10},
      inDesign: {x: 14, y: 20, w: 20, h: 10},
    }

    const REGION: Placed = {
      key: DESIGN.node,
      inPage: {x: NONE, y: NONE, w: SIDE, h: SIDE},
      inDesign: {x: NONE, y: NONE, w: SIDE, h: SIDE},
    }

    const shown: {size: {readonly width: number; readonly height: number} | null} = {size: null}

    const widthNow = (): number => shown.size?.width ?? TAB_WIDE

    const placedNow = (): Placed => (widthNow() === SIDE ? AT_THE_FRAME : AT_THE_TAB)

    const paintedPage = (): Uint8Array => {
      const width = widthNow()
      const one = placedNow()
      const data = new Uint8Array(width * SIDE * CHANNELS).fill(OPAQUE)
      for (let y = one.inPage.y; y < one.inPage.y + one.inPage.h; y += ONE)
        for (let x = one.inPage.x; x < one.inPage.x + one.inPage.w; x += ONE) {
          const outline =
            x === one.inPage.x ||
            y === one.inPage.y ||
            x === one.inPage.x + one.inPage.w - ONE ||
            y === one.inPage.y + one.inPage.h - ONE
          if (!outline || x >= width || y >= SIDE) continue
          const at = (y * width + x) * CHANNELS
          data[at] = BLACK
          data[at + AT_GREEN] = BLACK
          data[at + AT_BLUE] = BLACK
        }
      return writePng({width, height: SIDE, data})
    }

    const readingAt = (width: number): Measured => ({
      width,
      interval: {from: width, to: width, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: pageWhoseRegionIs(TARGET.key, {x: NONE, y: NONE, w: width, h: SIDE}, [
        {key: placedNow().key, box: placedNow().inPage},
      ]),
      cssom: {root: {key: TARGET.key, fingerprint: null, declarations: [], properties: {}, container: null}, byKey: {}},
      stamps: [],
    })

    const wholeRegion: Edge = {...pairedTo(DESIGN.node), left: {model: 'fom', key: DESIGN.node}, right: TARGET}

    const pairs = [pairedTo(AT_THE_TAB.key), wholeRegion]

    const THE_DOOR_REFUSED = 'the viewport door of this project refused to resize the page'

    const pictured = (directory: string, through: 'the tab' | 'the frame' | 'a mirror' | 'a refused door') =>
      Effect.gen(function* lookOnce() {
        const mapping: Mapping = reviveMapping({
          edges: [...pairs],
          standings: pairs.map((edge) => ({at: edgeStanding(edge), standing: {state: 'matched', edge, runs: 1}})),
          revision: 'r1',
          fingerprints: null,
        })
        const store = yield* MappingStore
        const revision = yield* store.write({
          ...STORED,
          mapping,
          observation: 'w1280',
          nodes: [
            seen('dom', TARGET.key),
            seen('fom', DESIGN.node),
            seen('fom', AT_THE_TAB.key),
            seen('dom', AT_THE_TAB.key),
          ],
          run: RUN,
          said: null,
        })
        const take = (picture: Picture) =>
          readPixels({
            session: SessionId.make('ses_corpus'),
            page: PAGE,
            design: DESIGN,
            region: RegionSchema.parse({model: 'fom', key: DESIGN.node}),
            statedWidth: SIDE,
            target: TARGET,
            fom: designWhoseRegionIs(DESIGN.node, {...DESIGN_ORIGIN, w: SIDE, h: SIDE}, [
              {key: AT_THE_TAB.key, box: inTheDesignPicture(AT_THE_FRAME)},
            ]),
            dom: picture.reading?.dom ?? null,
            laidOutAt: picture.reading?.width ?? null,
            put: picture.put,
            revision,
            pairs,
            tolerances: MEASURED_TOLERANCES,
            deadline: SHOT_DEADLINE,
          })
        return through === 'the tab'
          ? yield* take({reading: readingAt(TAB_WIDE), put: AS_THE_TAB_STANDS})
          : yield* picturedAtTheWidthTheDesignStates({
              at: {
                session: SessionId.make('ses_corpus'),
                page: PAGE,
                region: RegionSchema.parse({model: 'fom', key: DESIGN.node}),
                boundaries: [],
                deadline: SHOT_DEADLINE,
              },
              stated: SIDE,
              live: through === 'a mirror' ? null : readingAt(TAB_WIDE),
              take,
            })
      }).pipe(
        Effect.provideService(Measurer, {
          read: (asked) =>
            Effect.succeed({
              value: [readingAt(asked.widths[NONE] ?? widthNow())],
              complete: true,
              pending: [],
              unserved: [],
              probes: ONE,
              said: null,
            }),
        }),
        Effect.provideService(PageWidths, {
          read: () => Effect.succeed(shown.size),
          put: (asked) =>
            through === 'a refused door'
              ? Effect.fail(unreadable(PAGE, THE_DOOR_REFUSED))
              : Effect.sync(() => {
                  shown.size = asked.size
                  return shown.size
                }),
        }),
        Effect.provideService(
          PageShots,
          pageShots({
            byId: () =>
              Effect.succeed({
                id: PAGE.tab,
                url: `https://app.test${ROUTE}`,
                title: 'Corpus',
                focused: true,
                visible: true,
              }),
            operate: () =>
              Effect.succeed({image: Buffer.from(paintedPage()).toString('base64'), scale: ONE, devicePixelRatio: ONE}),
          }),
        ),
        Effect.provideService(DesignSource, {
          read: corpusDesignSource.read,
          shoot: () =>
            Effect.succeed({
              shot: {bytes: painted([REGION.inDesign, AT_THE_FRAME.inDesign]), width: SIDE, height: SIDE, scale: ONE},
            }),
        }),
        Effect.provide(
          Layer.merge(mappingStoreLayer(PROJECT), imageStoreLayer(join(directory, 'store'))).pipe(
            Layer.provideMerge(Layer.merge(storeDbLayer(join(directory, 'store')), celLayer)),
            Layer.provideMerge(NodeFileSystem.layer),
          ),
        ),
        Effect.scoped,
        Effect.orDie,
      )

    const asTheTabStands = await Effect.runPromise(pictured(tempDir('design-pixels-tab-width-'), 'the tab'))

    expect(
      asTheTabStands.compared,
      'a page rendered at the width the tab happens to be is another layout than the frame states, so nothing is compared and no crop pretends otherwise',
    ).toBeNull()
    expect(
      asTheTabStands.unread.map((one) => one.reason),
      'and the answer names both widths and why the page is not at the one the design states, rather than asking the reader to put it there',
    ).toEqual([
      expect.stringContaining(
        `states ${String(SIDE)} wide and the page is laid out ${String(TAB_WIDE)} wide, so the two pictures are of two layouts rather than of one layout at two scales: nothing was compared, and the two sides are kept apart. ${AS_THE_TAB_STANDS.reason}`,
      ),
    ])

    const atTheDesignsWidth = await Effect.runPromise(pictured(tempDir('design-pixels-frame-width-'), 'the frame'))
    const region = atTheDesignsWidth.pairs.find((one) => one.design.key === DESIGN.node)

    expect(
      region?.registered,
      'the page was put at the width the frame states before it was pictured, so the two crops of the region sit on one grid at no offset either way',
    ).toMatchObject({put: 'measured', dx: NONE, dy: NONE})
    expect(
      region?.registered.put === 'measured' && region.registered.atOffset === region.registered.atZero,
      'and nothing inside the window agrees better than no offset at all, so this is register rather than a tie',
    ).toBe(true)
    expect(shown.size, 'the page is handed back at the size it was shown at before the check borrowed it').toBeNull()

    const readOnlyInAMirror = await Effect.runPromise(pictured(tempDir('design-pixels-mirrored-'), 'a mirror'))
    const mirroredRegion = readOnlyInAMirror.pairs.find((one) => one.design.key === DESIGN.node)

    expect(
      readOnlyInAMirror.unread.map((one) => one.reason),
      'a page every reading of which was taken in a mirror names no box of itself, and that is a page to put at the width the frame states rather than a pair to refuse',
    ).toEqual([])
    expect(
      mirroredRegion?.registered,
      'put there it reads itself, so the region is compared on one grid exactly as a page read at the tab width is',
    ).toMatchObject({put: 'measured', dx: NONE, dy: NONE})
    expect(shown.size, 'and this page too is handed back at the size it was shown at').toBeNull()

    const theDoorRefused = await Effect.runPromise(pictured(tempDir('design-pixels-refused-door-'), 'a refused door'))

    expect(
      theDoorRefused.compared,
      'a door that refuses to resize leaves the page at the width the tab stands at, which is another layout, so nothing is compared',
    ).toBeNull()
    expect(
      theDoorRefused.unread.map((one) => one.reason),
      'and the half that could have put the page there says so in the answer, with the cause, beside the half that names the width: a reader is not asked to do what this call tried and failed to do',
    ).toEqual([
      expect.stringContaining(
        `design could not put this page at the ${String(SIDE)} the design states, so it pictured the page as it stands`,
      ),
    ])
    expect(
      theDoorRefused.unread.map((one) => one.reason),
      'and it carries what the door itself said, rather than restating that something went wrong',
    ).toEqual([expect.stringContaining(THE_DOOR_REFUSED)])
  })

  it('reads the picture and the register of the region off what the comparison weighed, so type the pass leaves out of its count is left out of its picture too', async () => {
    const CARD: Box = {x: 4, y: 4, w: 56, h: 56}

    const GLYPHS: Box = {x: 16, y: 20, w: 32, h: 28}

    const BASELINE_APART = 6

    const STRIPES = [22, 26, 30, 34, 38]

    const ONLY_THE_PAGE_PAINTS: Box = {x: 44, y: 8, w: 8, h: 8}

    const striped = (at: number): Box => ({x: GLYPHS.x, y: at, w: GLYPHS.w, h: ONE})

    const pageSide = [CARD, ONLY_THE_PAGE_PAINTS, ...STRIPES.map((at) => striped(at))]

    const designSide = [CARD, ...STRIPES.map((at) => striped(at + BASELINE_APART))]

    const wholeRegion: Edge = {...pairedTo(DESIGN.node), left: {model: 'fom', key: DESIGN.node}, right: TARGET}

    const directory = tempDir('design-pixels-weighed-')

    const seenPixels = await Effect.runPromise(
      Effect.gen(function* lookAtTheRegion() {
        const mapping: Mapping = reviveMapping({
          edges: [wholeRegion],
          standings: [{at: edgeStanding(wholeRegion), standing: {state: 'matched', edge: wholeRegion, runs: 1}}],
          revision: 'r1',
          fingerprints: null,
        })
        const store = yield* MappingStore
        const revision = yield* store.write({
          ...STORED,
          mapping,
          observation: 'w1280',
          nodes: [seen('dom', TARGET.key), seen('fom', DESIGN.node)],
          run: RUN,
          said: null,
        })
        return yield* readPixels({
          session: SessionId.make('ses_corpus'),
          page: PAGE,
          design: DESIGN,
          region: RegionSchema.parse({model: 'fom', key: DESIGN.node}),
          statedWidth: SIDE,
          target: TARGET,
          fom: designWhoseRegionIs(DESIGN.node, {...DESIGN_ORIGIN, w: SIDE, h: SIDE}, [
            {
              key: 'type',
              box: {x: GLYPHS.x + DESIGN_ORIGIN.x, y: GLYPHS.y + DESIGN_ORIGIN.y, w: GLYPHS.w, h: GLYPHS.h},
              textBoxes: [GLYPHS],
            },
          ]),
          dom: pageWhoseRegionIs(TARGET.key, {x: NONE, y: NONE, w: SIDE, h: SIDE}, [
            {key: 'type', box: GLYPHS, textBoxes: [GLYPHS]},
          ]),
          laidOutAt: SIDE,
          put: AS_THE_TAB_STANDS,
          revision,
          pairs: [wholeRegion],
          tolerances: MEASURED_TOLERANCES,
          deadline: SHOT_DEADLINE,
        })
      }).pipe(
        Effect.provideService(
          PageShots,
          pageShots({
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
                image: Buffer.from(painted(pageSide)).toString('base64'),
                scale: ONE,
                devicePixelRatio: ONE,
              }),
          }),
        ),
        Effect.provideService(DesignSource, {
          read: corpusDesignSource.read,
          shoot: () => Effect.succeed({shot: {bytes: painted(designSide), width: SIDE, height: SIDE, scale: ONE}}),
        }),
        Effect.provide(
          Layer.merge(mappingStoreLayer(PROJECT), imageStoreLayer(join(directory, 'store'))).pipe(
            Layer.provideMerge(Layer.merge(storeDbLayer(join(directory, 'store')), celLayer)),
            Layer.provideMerge(NodeFileSystem.layer),
          ),
        ),
        Effect.scoped,
        Effect.orDie,
      ),
    )

    const region = seenPixels.pairs.find((one) => one.design.key === DESIGN.node)
    const folder = join(directory, 'store', 'images')
    const difference =
      region?.pictures.pictured === 'crops'
        ? readPng(await readFile(join(folder, `${region.pictures.difference}.png`)))
        : null
    const inkIn = (box: Box): number => {
      if (difference === null) return NONE
      let found = NONE
      for (let y = box.y; y < box.y + box.h; y += ONE)
        for (let x = box.x; x < box.x + box.w; x += ONE)
          if ((difference.data[(y * difference.width + x) * CHANNELS + AT_ALPHA] ?? NONE) !== NONE) found += ONE
      return found
    }

    expect(
      region?.registered,
      'the two sides state their type at baselines six rows apart, which the comparison leaves out of what it weighs, so the register of the region is read off the boxes that remain and sits at no offset',
    ).toMatchObject({put: 'measured', dx: NONE, dy: NONE})
    expect(
      region?.registered.put === 'measured' && region.registered.atOffset === region.registered.atZero,
      'and nothing inside the window agrees better than none, so this is register rather than the baselines winning over the layout',
    ).toBe(true)
    expect(
      inkIn(GLYPHS),
      'the picture paints nothing where the comparison weighed nothing, so type that differs at every glyph edge is not drawn twice for a reader to puzzle over',
    ).toBe(NONE)
    expect(
      inkIn(ONLY_THE_PAGE_PAINTS) > NONE,
      'and what the page paints where the design states nothing is still drawn, because that is a difference the comparison did weigh',
    ).toBe(true)
  })
})
