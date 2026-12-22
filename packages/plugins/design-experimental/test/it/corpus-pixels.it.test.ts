import {Buffer} from 'node:buffer'
import {join} from 'node:path'
import {SessionId} from '@conciv/protocol/schema/session-id'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {readPixels} from '../../src/check/pixels.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'
import {DesignSource} from '../../src/services/design-source.js'
import {PageShots} from '../../src/services/page-shots.js'
import {imageStoreLayer} from '../../src/store/images.js'
import {storeDbLayer} from '../../src/store/mapping-store.js'
import {RegionSchema} from '../../src/tools/schemas.js'
import {CORPUS_DOOR, corpusDesignSource} from '../utils/corpus/design-source.js'
import {loadPageSides, loadRecordedShot} from '../utils/corpus/corpus.js'
import {pageShots, type PageDoor} from '../../src/shots/page-shots.js'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {SHOT_DEADLINE} from '../utils/shots.js'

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
      const sides = yield* Effect.promise(() => loadPageSides('chal1-figma3'))
      const target = sides.dom.byKey[TARGET.key]
      expect(target).toBeDefined()
      return yield* readPixels({
        session,
        page: PAGE,
        design: DESIGN,
        region: RegionSchema.parse({model: 'fom', key: DESIGN.node}),
        statedWidth: STATED,
        target: {model: 'dom', key: TARGET.key},
        dom: sides.dom,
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

  it('compares the recorded page region with the recorded design node, and says so rather than nothing when no run of this store can hold the pictures', async () => {
    const page = await loadRecordedShot(RECORDED_PAGE)
    const seen = await Effect.runPromise(looked(tempDir('design-corpus-pixels-'), page))

    expect(seen.page, 'this store names no run, so there is nothing for an asset to belong to').toBeNull()
    expect(seen.design).toBeNull()
    expect(
      seen.unread.map((one) => one.reason),
      'the comparison was made and the answer states that neither picture could be kept',
    ).toEqual([expect.stringContaining('neither picture could be kept')])
    expect(
      seen.compared,
      'the two recordings are the same size, so the whole of each was compared and nothing of either fell outside',
    ).toEqual({region: {x: 0, y: 0, w: SIDE, h: SIDE}, outside: {page: 0, design: 0}})
    expect([...seen.differences, ...seen.unattributed].length, 'the comparison still happened').toBeGreaterThan(0)
    expect(
      [...seen.differences, ...seen.unattributed].reduce((total, one) => total + one.box.w * one.box.h, 0),
    ).toBeGreaterThanOrEqual(PATCH)
  })
})
