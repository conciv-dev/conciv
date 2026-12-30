import {Effect, Layer} from 'effect'
import {readFile} from 'node:fs/promises'
import {describe, expect, it} from 'vitest'
import {writePng} from '../../src/raster/raster.js'
import {READER_FORMAT} from '../../src/model/tree.js'
import {readShot} from '../../src/store/shot-cache.js'
import {ImageStore} from '../../src/services/images.js'
import {designs} from '../../src/store/store-schema.js'
import {imageStoreLayer} from '../../src/store/images.js'
import {StoreDb, storeDbLayer} from '../../src/store/database.js'
import * as NodeServices from '@effect/platform-node/NodeServices'

describe('an asset the design draws', () => {
  const DESIGN = {file: 'team', node: '2652:2497'}

  const RENDER = 'render-of-the-team-section'

  const ONE_PIXEL = {width: 1, height: 1}

  const SIZE = {width: 40, height: 40}

  const RENDERED = {kind: 'rendered', designSource: 'the Figma REST API'} as const

  const temporary = (named: string): string => `${process.env.TMPDIR ?? '/tmp'}/design-${named}-${String(process.pid)}`

  it('writes the bytes under a file named for what they are, hands the caller that path, and leaves the png render of the same node beside it', async () => {
    const directory = temporary('drawn-assets')
    const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><image href="data:image/png;base64,${'A'.repeat(5000)}"/></svg>`

    const opened = await Effect.runPromise(
      Effect.gen(function* keepWhatTheDesignDraws() {
        const db = yield* StoreDb
        const pictures = yield* ImageStore
        yield* db.insert(designs).values({
          ...DESIGN,
          version: null,
          render: RENDER,
          designSource: RENDERED.designSource,
          readerFormat: READER_FORMAT,
          document: {nodes: {}},
          reclaimed: null,
          at: Date.now(),
        })
        const kept = yield* pictures.keepDrawing({
          design: DESIGN,
          bytes: new TextEncoder().encode(drawing),
          format: 'svg',
          ...SIZE,
          producer: RENDERED,
        })
        yield* pictures.keep({
          bytes: writePng({...ONE_PIXEL, data: Uint8Array.of(0, 0, 0, 255)}),
          ...ONE_PIXEL,
          name: {of: 'export', producer: RENDERED, role: 'design', ...DESIGN, render: RENDER, scale: 1},
        })
        const shot = yield* readShot({db, directory, ...DESIGN, render: RENDER, scale: 1})
        return {kept, shot}
      }).pipe(
        Effect.provide(
          imageStoreLayer(directory).pipe(
            Layer.provideMerge(storeDbLayer(directory)),
            Layer.provideMerge(NodeServices.layer),
          ),
        ),
        Effect.scoped,
      ),
    )

    expect(opened.kept).toStrictEqual({opens: 'file', path: expect.stringMatching(/\/images\/[0-9a-f]+\.svg$/)})
    expect(
      opened.kept.opens === 'file' ? await readFile(opened.kept.path, 'utf8') : null,
      'the file the row names holds the whole export, not a string something along the way was free to cut',
    ).toBe(drawing)
    expect(
      opened.shot.state,
      'and the png render of the same node at the same scale is still the picture the check reads',
    ).toBe('held')
  })
})
