import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {eq} from 'drizzle-orm'
import {Clock, Effect, FileSystem, Layer} from 'effect'
import type {DesignError} from '../errors/errors.js'
import {ImageStore} from '../services/images.js'
import {readPng, type Pixels} from '../raster/raster.js'
import {StoreDb, storeFailed, type StoreDatabase} from './mapping-store.js'
import {images} from './store-schema.js'

export type ImageRef = {
  readonly digest: string
  readonly bytes: number
  readonly width: number
  readonly height: number
}

export type ImageRead =
  | {readonly state: 'read'; readonly ref: ImageRef; readonly pixels: Pixels; readonly bytes: Uint8Array}
  | {readonly state: 'unread'; readonly digest: string; readonly why: string}

const IMAGES_FOLDER = 'images'

const DIGEST = 'sha256'

const NO_ROW = 'no row in the store holds this digest'

const NO_FILE = 'the file the row names is not under the storage directory'

const WRONG_BYTES = 'the file under the storage directory does not hash to the digest the row names'

const NOT_A_PNG = 'the file the row names is not a readable png'

const digested = (bytes: Uint8Array): string => createHash(DIGEST).update(bytes).digest('hex')

const imageFile = (directory: string, digest: string): string => join(directory, IMAGES_FOLDER, `${digest}.png`)

export const keepImage = (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly bytes: Uint8Array
  readonly width: number
  readonly height: number
}): Effect.Effect<ImageRef, DesignError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const digest = digested(input.bytes)
    const file = imageFile(input.directory, digest)
    yield* fs.makeDirectory(join(input.directory, IMAGES_FOLDER), {recursive: true}).pipe(Effect.mapError(storeFailed))
    const already = yield* fs.exists(file).pipe(Effect.mapError(storeFailed))
    if (!already) yield* fs.writeFile(file, input.bytes).pipe(Effect.mapError(storeFailed))
    const ref: ImageRef = {digest, bytes: input.bytes.length, width: input.width, height: input.height}
    const at = yield* Clock.currentTimeMillis
    yield* input.db
      .insert(images)
      .values({...ref, at})
      .onConflictDoNothing()
      .pipe(Effect.mapError(storeFailed))
    return ref
  })

export const readImage = (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly digest: string
}): Effect.Effect<ImageRead, DesignError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const {digest} = input
    const found = yield* input.db
      .select({digest: images.digest, bytes: images.bytes, width: images.width, height: images.height})
      .from(images)
      .where(eq(images.digest, digest))
      .limit(1)
      .pipe(Effect.mapError(storeFailed))
    const ref = found[0]
    if (ref === undefined) return {state: 'unread', digest, why: NO_ROW}
    const file = imageFile(input.directory, digest)
    const there = yield* fs.exists(file).pipe(Effect.mapError(storeFailed))
    if (!there) return {state: 'unread', digest, why: NO_FILE}
    const bytes = yield* fs.readFile(file).pipe(Effect.mapError(storeFailed))
    if (digested(bytes) !== digest) return {state: 'unread', digest, why: WRONG_BYTES}
    const pixels = readPng(bytes)
    if (pixels === null) return {state: 'unread', digest, why: NOT_A_PNG}
    return {state: 'read', ref, pixels, bytes}
  })

export const imageStoreLayer = (directory: string) =>
  Layer.effect(ImageStore)(
    Effect.gen(function* () {
      const db = yield* StoreDb
      const fs = yield* FileSystem.FileSystem
      return {
        keep: (input) => keepImage({db, directory, ...input}).pipe(Effect.provideService(FileSystem.FileSystem, fs)),
      } satisfies ImageStore
    }),
  )
