import {readdir, rm} from 'node:fs/promises'
import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, FileSystem, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {keepImage, readImage} from '../../src/store/images.js'
import {StoreDb, storeDbLayer} from '../../src/store/mapping-store.js'
import {images} from '../../src/store/store-schema.js'
import {writePng} from '../../src/raster/raster.js'
import {INK, flat} from '../utils/raster-fixture.js'

describe('the images a run keeps', () => {
  const SIDE = 8

  const FOLDER = 'images'

  const run = <Value>(
    directory: string,
    body: (db: Effect.Success<typeof StoreDb>) => Effect.Effect<Value, unknown, FileSystem.FileSystem>,
  ) =>
    Effect.runPromise(
      StoreDb.pipe(
        Effect.flatMap(body),
        Effect.provide(storeDbLayer(directory).pipe(Layer.provideMerge(NodeFileSystem.layer))),
        Effect.scoped,
        Effect.orDie,
      ),
    )

  it('writes one file and one row when two runs render the same pixels', async () => {
    const directory = tempDir('design-images-')
    const bytes = writePng(flat({side: SIDE, colour: INK}))
    const kept = await run(directory, (db) =>
      Effect.gen(function* () {
        const first = yield* keepImage({db, directory, bytes, width: SIDE, height: SIDE})
        const again = writePng(flat({side: SIDE, colour: INK}))
        const second = yield* keepImage({db, directory, bytes: again, width: SIDE, height: SIDE})
        const rows = yield* db.select({digest: images.digest, bytes: images.bytes}).from(images)
        return {first, second, rows}
      }),
    )
    expect(kept.second.digest).toBe(kept.first.digest)
    expect(kept.rows).toEqual([{digest: kept.first.digest, bytes: bytes.length}])
    expect(await readdir(join(directory, FOLDER))).toEqual([`${kept.first.digest}.png`])
  })

  it('reads a reference whose file a cleanup removed as unread rather than as agreement', async () => {
    const directory = tempDir('design-images-')
    const bytes = writePng(flat({side: SIDE, colour: INK}))
    const before = await run(directory, (db) =>
      Effect.gen(function* () {
        const ref = yield* keepImage({db, directory, bytes, width: SIDE, height: SIDE})
        return yield* readImage({db, directory, digest: ref.digest})
      }),
    )
    expect(before.state).toBe('read')
    const digest = before.state === 'read' ? before.ref.digest : ''
    await rm(join(directory, FOLDER, `${digest}.png`))
    const after = await run(directory, (db) => readImage({db, directory, digest}))
    expect(after.state).toBe('unread')
    expect(after.state === 'unread' ? after.why : '').toContain('not under the storage directory')
  })
})
