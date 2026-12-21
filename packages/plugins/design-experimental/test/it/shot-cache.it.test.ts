import {Buffer} from 'node:buffer'
import {rm} from 'node:fs/promises'
import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {cachedFigmaApi, mintRender, readNodesDocument, type FigmaApi} from '../../src/figma/figma-api.js'
import type {Shot} from '../../src/model/shot.js'
import {figmaDesignShots} from '../../src/shots/design-shots.js'
import {readDesignThroughStore} from '../../src/store/design-cache.js'
import {StoreDb, storeDbLayer} from '../../src/store/mapping-store.js'
import {ONE_PIXEL_PNG, SHOT_DEADLINE} from '../utils/shots.js'

describe('the picture Figma renders of a design node', () => {
  const DESIGN = {file: 'FILE', node: '1:2'}

  const SCALE = 1

  const ONE_CALL = 1

  const TWO_CALLS = 2

  const IMAGES = 'images'

  const PIXEL = new Uint8Array(Buffer.from(ONE_PIXEL_PNG, 'base64'))

  const drawn = (edited: {readonly strokes: readonly unknown[]}) => ({
    nodes: {
      [DESIGN.node]: {
        document: {
          id: DESIGN.node,
          name: 'Card',
          type: 'FRAME',
          absoluteBoundingBox: {x: 0, y: 0, width: 100, height: 50},
          strokes: edited.strokes,
          children: [],
        },
      },
    },
  })

  const figma = (live: {version: string; body: () => unknown}) => {
    const spent = {image: 0, nodes: 0}
    const api: FigmaApi = {
      version: () => Effect.sync(() => live.version),
      nodes: (ref) =>
        Effect.sync(() => {
          spent.nodes += ONE_CALL
          return live.body()
        }).pipe(
          Effect.flatMap((raw) =>
            Effect.map(readNodesDocument(raw, ref), (document) => ({document, render: mintRender(raw, ref)})),
          ),
        ),
      image: (_ref, scale) =>
        Effect.sync(() => {
          spent.image += ONE_CALL
          return {bytes: PIXEL, width: 1, height: 1, scale} satisfies Shot
        }),
    }
    return {api, spent}
  }

  const asked = (input: {readonly api: FigmaApi; readonly storage: string; readonly reads: number}) =>
    Effect.gen(function* () {
      const db = yield* StoreDb
      yield* readDesignThroughStore({api: input.api, db, ref: DESIGN})
      const cached = yield* cachedFigmaApi({api: input.api, db, directory: input.storage})
      const shots = figmaDesignShots(cached)
      return yield* Effect.forEach(
        Array.from({length: input.reads}, () => DESIGN),
        (ref) => shots.export({ref, scale: SCALE, deadline: SHOT_DEADLINE}),
      )
    }).pipe(
      Effect.provide(storeDbLayer(input.storage).pipe(Layer.provideMerge(NodeFileSystem.layer))),
      Effect.scoped,
      Effect.orDie,
    )

  it('is asked for once when two checks want the same unchanged node, and the next process is served from the store', async () => {
    const storage = join(tempDir('design-shot-cache-'), 'store')
    const {api, spent} = figma({version: 'v1', body: () => drawn({strokes: []})})

    const inProcess = await Effect.runPromise(asked({api, storage, reads: 2}))
    const afterProcess = spent.image
    const restarted = await Effect.runPromise(asked({api, storage, reads: 1}))

    expect(inProcess.map((one) => ('shot' in one ? one.shot.width : null))).toEqual([1, 1])
    expect(afterProcess).toBe(ONE_CALL)
    expect(restarted.map((one) => ('shot' in one ? one.shot.bytes.length : 0))).toEqual([PIXEL.length])
    expect(spent.image).toBe(ONE_CALL)
  })

  it('is asked for again when the node gained a stroke, a change the design schema does not carry', async () => {
    const storage = join(tempDir('design-shot-stroke-'), 'store')
    const live = {version: 'v1', body: () => drawn({strokes: []})}
    const {api, spent} = figma(live)

    await Effect.runPromise(asked({api, storage, reads: 1}))
    const before = spent.image
    live.version = 'v2'
    live.body = () => drawn({strokes: [{type: 'SOLID', color: {r: 1, g: 0, b: 0, a: 1}}]})
    await Effect.runPromise(asked({api, storage, reads: 1}))

    expect(before).toBe(ONE_CALL)
    expect(spent.image).toBe(TWO_CALLS)
  })

  it('is asked for again when the bytes the stored row names are gone, rather than answered with nothing', async () => {
    const storage = join(tempDir('design-shot-swept-'), 'store')
    const {api, spent} = figma({version: 'v1', body: () => drawn({strokes: []})})

    await Effect.runPromise(asked({api, storage, reads: 1}))
    await rm(join(storage, IMAGES), {recursive: true, force: true})
    const swept = await Effect.runPromise(asked({api, storage, reads: 1}))

    expect(swept.map((one) => ('shot' in one ? one.shot.width : null))).toEqual([1])
    expect(spent.image).toBe(TWO_CALLS)
  })
})
