import {readdir, rm} from 'node:fs/promises'
import {join} from 'node:path'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {eq} from 'drizzle-orm'
import {Clock, Effect, FileSystem, Layer} from 'effect'
import {describe, expect, it} from 'vitest'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {keepImage, readImage, sweepImages} from '../../src/store/images.js'
import {StoreDb, storeDbLayer} from '../../src/store/mapping-store.js'
import {assets, images} from '../../src/store/store-schema.js'
import {MEASURED_RETENTION} from '../../src/pairing/retention.js'
import {writePng} from '../../src/raster/raster.js'
import {INK, flat} from '../utils/raster-fixture.js'

describe('the images a run keeps', () => {
  const SIDE = 8

  const FOLDER = 'images'

  const NAMED = {of: 'export', role: 'design', file: 'FILE', node: '1:2', render: 'render', scale: 1} as const

  const ALSO_NAMED = {of: 'export', role: 'design', file: 'FILE', node: '1:3', render: 'render', scale: 1} as const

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
        const first = yield* keepImage({db, directory, bytes, width: SIDE, height: SIDE, name: NAMED})
        const again = writePng(flat({side: SIDE, colour: INK}))
        const second = yield* keepImage({db, directory, bytes: again, width: SIDE, height: SIDE, name: ALSO_NAMED})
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
        const ref = yield* keepImage({db, directory, bytes, width: SIDE, height: SIDE, name: NAMED})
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
  it('keeps a picture whose referrer is not written yet, and sweeps it once it is older than the grace period', async () => {
    const directory = tempDir('design-images-')
    const bytes = writePng(flat({side: SIDE, colour: INK}))
    const swept = await run(directory, (db) =>
      Effect.gen(function* () {
        const ref = yield* keepImage({db, directory, bytes, width: SIDE, height: SIDE, name: NAMED})
        yield* db.delete(assets).where(eq(assets.digest, ref.digest))
        const inside = yield* sweepImages({db, directory, retention: MEASURED_RETENTION, plan: false})
        const held = yield* readImage({db, directory, digest: ref.digest})
        const now = yield* Clock.currentTimeMillis
        yield* db
          .update(images)
          .set({at: now - MEASURED_RETENTION.graceMs - 1})
          .where(eq(images.digest, ref.digest))
        const past = yield* sweepImages({db, directory, retention: MEASURED_RETENTION, plan: false})
        const gone = yield* readImage({db, directory, digest: ref.digest})
        return {digest: ref.digest, inside, held, past, gone}
      }),
    )
    expect(swept.inside.took).toEqual([])
    expect(swept.inside.stopped).toBe('under the ceiling')
    expect(swept.held.state).toBe('read')
    expect(swept.past.took).toEqual([swept.digest])
    expect(swept.past.bytes).toBe(bytes.length)
    expect(await readdir(join(directory, FOLDER))).toEqual([])
    expect(swept.gone.state).toBe('unread')
    expect(swept.gone.state === 'unread' ? swept.gone.why : '').toContain('reclaimed')
  })

  it('reads what a sweep would take without taking it', async () => {
    const directory = tempDir('design-images-')
    const bytes = writePng(flat({side: SIDE, colour: INK}))
    const planned = await run(directory, (db) =>
      Effect.gen(function* () {
        const ref = yield* keepImage({db, directory, bytes, width: SIDE, height: SIDE, name: NAMED})
        yield* db.delete(assets).where(eq(assets.digest, ref.digest))
        const now = yield* Clock.currentTimeMillis
        yield* db
          .update(images)
          .set({at: now - MEASURED_RETENTION.graceMs - 1})
          .where(eq(images.digest, ref.digest))
        const plan = yield* sweepImages({db, directory, retention: MEASURED_RETENTION, plan: true})
        const still = yield* readImage({db, directory, digest: ref.digest})
        return {digest: ref.digest, plan, still}
      }),
    )
    expect(planned.plan.plan).toBe(true)
    expect(planned.plan.took).toEqual([planned.digest])
    expect(planned.still.state).toBe('read')
  })
})
