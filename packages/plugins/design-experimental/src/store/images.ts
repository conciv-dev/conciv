import {join} from 'node:path'
import {readRenderKey} from './renders.js'
import type {AssetRole} from '../model/row.js'
import {sweepMachine} from './sweep-machine.js'
import {ImageStore} from '../services/images.js'
import {assets, images} from './store-schema.js'
import {imageDigest} from '../identity/hashes.js'
import type {Revision} from '../model/mapping.js'
import type {AssetProducer} from '../model/shot.js'
import type {DesignError} from '../errors/errors.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {Swept, SweptAsset} from '../model/sweep.js'
import {type Pixels, readPng} from '../raster/raster.js'
import {and, eq, inArray, isNull, notInArray, sql} from 'drizzle-orm'
import {type StoreDatabase, StoreDb, storeFailed} from './database.js'
import {ASSET_RETENTION, type Retention} from '../pairing/retention.js'
import {Clock, Effect, FileSystem, Layer, Option, Semaphore} from 'effect'
import type {AssetOpens, DesignRef, PicturesHeld} from '../tools/schemas.js'
import type {AssetName, BytesRead, ImageFormat, ImageRef, KeptImage} from '../model/image.js'

export type ImageRead =
  | {readonly state: 'read'; readonly ref: ImageRef; readonly pixels: Pixels; readonly bytes: Uint8Array}
  | {readonly state: 'unread'; readonly digest: string; readonly why: string; readonly reclaimed: number | null}

const IMAGES_FOLDER = 'images'

const NO_ROW = 'no row in the store holds this digest'

const NO_FILE = 'the file the row names is not under the storage directory'

const WRONG_BYTES = 'the file under the storage directory does not hash to the digest the row names'

const NOT_A_PNG = 'the file the row names is not a readable png'

const RECLAIMED = 'the bytes this digest names were reclaimed by the sweep at'

const ONE_ROW = 1

const NOTHING = 0

const ALREADY_SWEEPING = 'a sweep was already running'

const PNG: ImageFormat = 'png'

const A_DRAWING_RENDERS_AT_ANY_SCALE = 1

const DRAWN_ROLE: AssetRole = 'drawn'

const NO_FOLDER = 'this store holds no pictures at all, so there is no folder under it a digest names a file in'

const NO_RENDER =
  'no read of this design node, or of one containing it, is held, so nothing names the render these bytes were drawn from and keeping them would leave bytes the sweep takes for unreachable'

const imageFile = (input: {
  readonly directory: string
  readonly digest: string
  readonly format: ImageFormat
}): string => join(input.directory, IMAGES_FOLDER, `${input.digest}.${input.format}`)

const picturesHeld = (input: {
  readonly directory: string
}): Effect.Effect<PicturesHeld, DesignError, FileSystem.FileSystem> =>
  Effect.gen(function* sayWhereThePicturesAre() {
    const fs = yield* FileSystem.FileSystem
    const folder = join(input.directory, IMAGES_FOLDER)
    const there = yield* fs.exists(folder).pipe(Effect.mapError(storeFailed))
    return there ? {held: 'folder', folder, suffix: `.${PNG}`} : {held: 'unread', reason: NO_FOLDER}
  })

const namedRun = (revision: Revision): number => Number.parseInt(revision, 10)

const named = (input: AssetName) =>
  input.of === 'run'
    ? {
        role: input.role,
        run: namedRun(input.run),
        region: input.region,
        picturedNode: input.picturedNode,
      }
    : {role: input.role, file: input.file, node: input.node, render: input.render, scale: input.scale}

const PICTURES_THE_REGION = sql`${assets.picturedNode} is null`

const PICTURES_A_NODE = sql`${assets.picturedNode} is not null`

const conflictOn = (name: AssetName) => {
  if (name.of === 'export')
    return {target: [assets.file, assets.node, assets.render, assets.scale, assets.role], targetWhere: undefined}
  return name.picturedNode === null
    ? {target: [assets.run, assets.region, assets.role], targetWhere: PICTURES_THE_REGION}
    : {target: [assets.run, assets.region, assets.role, assets.picturedNode], targetWhere: PICTURES_A_NODE}
}

type Kept = {
  readonly run: Revision
  readonly region: string
  readonly picturedNode: string | null
}

const namesTheScope = (kept: Kept) =>
  and(
    eq(assets.run, namedRun(kept.run)),
    eq(assets.region, kept.region),
    kept.picturedNode === null ? PICTURES_THE_REGION : eq(assets.picturedNode, kept.picturedNode),
  )

const keepOnlyRoles = (
  input: Kept & {readonly db: StoreDatabase; readonly roles: readonly AssetRole[]},
): Effect.Effect<void, DesignError> =>
  input.db
    .delete(assets)
    .where(and(namesTheScope(input), notInArray(assets.role, [...input.roles])))
    .pipe(Effect.asVoid, Effect.mapError(storeFailed))

export const keepImage = (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly bytes: Uint8Array
  readonly width: number
  readonly height: number
  readonly format?: ImageFormat
  readonly name: AssetName
}): Effect.Effect<KeptImage, DesignError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const digest = imageDigest(input.bytes)
    const format = input.format ?? PNG
    const file = imageFile({directory: input.directory, digest, format})
    yield* fs.makeDirectory(join(input.directory, IMAGES_FOLDER), {recursive: true}).pipe(Effect.mapError(storeFailed))
    const already = yield* fs.exists(file).pipe(Effect.mapError(storeFailed))
    if (!already) yield* fs.writeFile(file, input.bytes).pipe(Effect.mapError(storeFailed))
    const ref: ImageRef = {digest, bytes: input.bytes.length, width: input.width, height: input.height}
    const at = yield* Clock.currentTimeMillis
    yield* input.db
      .insert(images)
      .values({...ref, format, at, reclaimed: null})
      .onConflictDoUpdate({target: images.digest, set: {reclaimed: null}})
      .pipe(Effect.mapError(storeFailed))
    const naming = conflictOn(input.name)
    const produced = {digest, producer: input.name.producer, at, reclaimed: null}
    yield* input.db
      .insert(assets)
      .values({...named(input.name), ...produced})
      .onConflictDoUpdate({...naming, set: produced})
      .pipe(Effect.mapError(storeFailed))
    return {...ref, path: file}
  })

const keepDrawing = (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly design: DesignRef
  readonly bytes: Uint8Array
  readonly format: ImageFormat
  readonly width: number
  readonly height: number
  readonly producer: AssetProducer
}): Effect.Effect<AssetOpens, DesignError, FileSystem.FileSystem> =>
  Effect.gen(function* keepWhatTheDesignDraws() {
    const render = yield* readRenderKey({db: input.db, ref: input.design})
    if (render === null) return {opens: 'unread', reason: NO_RENDER}
    const kept = yield* keepImage({
      db: input.db,
      directory: input.directory,
      bytes: input.bytes,
      width: input.width,
      height: input.height,
      format: input.format,
      name: {
        of: 'export',
        producer: input.producer,
        role: DRAWN_ROLE,
        file: input.design.file,
        node: input.design.node,
        render,
        scale: A_DRAWING_RENDERS_AT_ANY_SCALE,
      },
    })
    return {opens: 'file', path: kept.path}
  })

const readImageBytes = (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly digest: string
}): Effect.Effect<BytesRead, DesignError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const {digest} = input
    const found = yield* input.db
      .select({
        digest: images.digest,
        bytes: images.bytes,
        width: images.width,
        height: images.height,
        format: images.format,
        reclaimed: images.reclaimed,
      })
      .from(images)
      .where(eq(images.digest, digest))
      .limit(ONE_ROW)
      .pipe(Effect.mapError(storeFailed))
    const row = found[0]
    if (row === undefined) return {state: 'unread', digest, why: NO_ROW, reclaimed: null}
    if (row.reclaimed !== null)
      return {state: 'unread', digest, why: `${RECLAIMED} ${String(row.reclaimed)}`, reclaimed: row.reclaimed}
    const ref: ImageRef = {digest: row.digest, bytes: row.bytes, width: row.width, height: row.height}
    const file = imageFile({directory: input.directory, digest, format: row.format})
    const there = yield* fs.exists(file).pipe(Effect.mapError(storeFailed))
    if (!there) return {state: 'unread', digest, why: NO_FILE, reclaimed: null}
    const bytes = yield* fs.readFile(file).pipe(Effect.mapError(storeFailed))
    if (imageDigest(bytes) !== digest) return {state: 'unread', digest, why: WRONG_BYTES, reclaimed: null}
    return {state: 'read', ref, bytes}
  })

export const readImage = (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly digest: string
}): Effect.Effect<ImageRead, DesignError, FileSystem.FileSystem> =>
  Effect.map(readImageBytes(input), (read): ImageRead => {
    if (read.state === 'unread') return read
    const pixels = readPng(read.bytes)
    if (pixels === null) return {state: 'unread', digest: read.ref.digest, why: NOT_A_PNG, reclaimed: null}
    return {state: 'read', ref: read.ref, pixels, bytes: read.bytes}
  })

const REACHABLE = sql<number>`exists (
  select 1 from assets a
  where a.digest = ${images.digest} and a.reclaimed is null
    and ((a.run is not null and exists (select 1 from runs where runs.run_id = a.run))
      or (a.file is not null and exists (select 1 from designs where designs.file = a.file and designs.render = a.render)))
)`

type HeldAsset = SweptAsset & {readonly format: ImageFormat}

const heldAssets = (db: StoreDatabase): Effect.Effect<readonly HeldAsset[], DesignError> =>
  db
    .select({
      digest: images.digest,
      bytes: images.bytes,
      at: images.at,
      format: images.format,
      reachable: REACHABLE.mapWith(Number),
    })
    .from(images)
    .where(isNull(images.reclaimed))
    .pipe(
      Effect.map((rows) => rows.map((row) => ({...row, reachable: row.reachable !== NOTHING}))),
      Effect.mapError(storeFailed),
    )

const reclaim = (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly take: readonly HeldAsset[]
  readonly at: number
}): Effect.Effect<void, DesignError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const {db, take, at} = input
    if (take.length === NOTHING) return
    const digests = take.map((asset) => asset.digest)
    for (const asset of take)
      yield* fs
        .remove(imageFile({directory: input.directory, digest: asset.digest, format: asset.format}), {force: true})
        .pipe(Effect.mapError(storeFailed))
    yield* db
      .update(images)
      .set({reclaimed: at})
      .where(inArray(images.digest, digests))
      .pipe(Effect.mapError(storeFailed))
    yield* db
      .update(assets)
      .set({reclaimed: at})
      .where(inArray(assets.digest, digests))
      .pipe(Effect.mapError(storeFailed))
  }).pipe(Effect.uninterruptible)

const sweepImages = Effect.fn('design.sweep')(function* (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly retention: Retention
  readonly plan: boolean
}) {
  const held = yield* heldAssets(input.db)
  const now = yield* Clock.currentTimeMillis
  const decided = sweepMachine({assets: held, now, retention: input.retention})
  const taken = new Set(decided.take)
  if (!input.plan)
    yield* reclaim({
      db: input.db,
      directory: input.directory,
      take: held.filter((asset) => taken.has(asset.digest)),
      at: now,
    })
  const swept: Swept = {
    took: decided.take,
    bytes: decided.bytes,
    held: decided.held,
    kept: held.length - decided.take.length,
    stopped: decided.stopped,
    plan: input.plan,
  }
  yield* Log.info(
    input.plan
      ? 'design read what an asset sweep would take and took nothing'
      : 'design swept the assets no kept run still names',
    {...swept, took: swept.took.length, ceilingBytes: input.retention.ceilingBytes},
  )
  return swept
})

export const imageStoreLayer = (directory: string) =>
  Layer.effect(ImageStore)(
    Effect.gen(function* () {
      const db = yield* StoreDb
      const fs = yield* FileSystem.FileSystem
      const sweeping = yield* Semaphore.make(ONE_ROW)
      const onDisk = <Value>(work: Effect.Effect<Value, DesignError, FileSystem.FileSystem>) =>
        Effect.provideService(work, FileSystem.FileSystem, fs)
      return {
        keep: (input) => onDisk(keepImage({db, directory, ...input})),
        keepDrawing: (input) => onDisk(keepDrawing({db, directory, ...input})),
        keepOnly: (input) => keepOnlyRoles({db, ...input}),
        sweep: (input) =>
          Effect.map(
            sweeping.withPermitsIfAvailable(ONE_ROW)(
              onDisk(sweepImages({db, directory, retention: ASSET_RETENTION, plan: input.plan})),
            ),
            Option.getOrElse((): Swept => ({
              took: [],
              bytes: NOTHING,
              held: NOTHING,
              kept: NOTHING,
              stopped: ALREADY_SWEEPING,
              plan: input.plan,
            })),
          ),
        bytes: (digest) => onDisk(readImageBytes({db, directory, digest})),
        where: onDisk(picturesHeld({directory})),
      } satisfies ImageStore
    }),
  )
