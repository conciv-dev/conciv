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
import type {Edge} from '../../src/model/edge.js'
import type {Box} from '../../src/model/geometry.js'
import type {FomEffect, FomShadow} from '../../src/model/nodes.js'
import {edgeStanding, reviveMapping, type Mapping} from '../../src/model/mapping.js'
import type {RunFacts} from '../../src/model/run.js'
import {MEASURED_BAND, MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {readPng, writePng} from '../../src/raster/raster.js'
import {DesignSource} from '../../src/services/design-source.js'
import {MappingStore} from '../../src/services/mapping-store.js'
import {PageShots} from '../../src/services/page-shots.js'
import {pageShots} from '../../src/shots/page-shots.js'
import {celLayer} from '../../src/store/cel.js'
import {imageStoreLayer} from '../../src/store/images.js'
import {mappingStoreLayer, storeDbLayer} from '../../src/store/mapping-store.js'
import type {SeenNode} from '../../src/store/seen.js'
import {corpusDesignSource} from '../utils/corpus/design-source.js'
import {RegionSchema} from '../../src/tools/schemas.js'
import {designWhoseRegionIs, pageWhoseRegionIs, SHOT_DEADLINE} from '../utils/shots.js'

describe('a crop names its own side: each side of a pair is cut at the box its own picture states for it', () => {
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
})
