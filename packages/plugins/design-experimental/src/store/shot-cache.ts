import {and, desc, eq, isNotNull} from 'drizzle-orm'
import {Clock, Effect, FileSystem} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {FigmaNode} from '../figma/figma-schema.js'
import type {Shot} from '../model/shot.js'
import type {DesignRef} from '../tools/schemas.js'
import {keepImage, readImage} from './images.js'
import {storeFailed, type StoreDatabase} from './mapping-store.js'
import {designs, shots} from './store-schema.js'

export type HeldShot = {readonly shot: Shot; readonly digest: string}

const ONE_ROW = 1

const READS_SEARCHED = 8

const holds = (node: FigmaNode, id: string): boolean =>
  node.id === id || (node.children ?? []).some((child) => holds(child, id))

const covers = (
  document: {readonly nodes: Readonly<Record<string, {readonly document: FigmaNode} | null>>},
  id: string,
) => Object.values(document.nodes).some((read) => read !== null && holds(read.document, id))

export const readRenderKey = (input: {
  readonly db: StoreDatabase
  readonly ref: DesignRef
}): Effect.Effect<string | null> =>
  Effect.gen(function* () {
    const {db, ref} = input
    const rows = yield* db
      .select({node: designs.node, render: designs.render, document: designs.document})
      .from(designs)
      .where(and(eq(designs.file, ref.file), isNotNull(designs.render)))
      .orderBy(desc(designs.at))
      .limit(READS_SEARCHED)
      .pipe(Effect.orElseSucceed(() => []))
    const named = rows.find((row) => row.node === ref.node)
    if (named !== undefined) return named.render
    return rows.find((row) => covers(row.document, ref.node))?.render ?? null
  })

export const readShot = (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly file: string
  readonly node: string
  readonly render: string
  readonly scale: number
}): Effect.Effect<HeldShot | null, DesignError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const {db, directory, file, node, render, scale} = input
    const rows = yield* db
      .select({digest: shots.digest})
      .from(shots)
      .where(and(eq(shots.file, file), eq(shots.node, node), eq(shots.render, render), eq(shots.scale, scale)))
      .limit(ONE_ROW)
      .pipe(Effect.mapError(storeFailed))
    const row = rows[0]
    if (row === undefined) return null
    const read = yield* readImage({db, directory, digest: row.digest})
    if (read.state === 'unread') return null
    return {
      shot: {bytes: read.bytes, width: read.ref.width, height: read.ref.height, scale},
      digest: read.ref.digest,
    }
  })

export const keepShot = (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly file: string
  readonly node: string
  readonly render: string
  readonly scale: number
  readonly shot: Shot
}): Effect.Effect<string, DesignError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const {db, directory, file, node, render, scale, shot} = input
    const kept = yield* keepImage({db, directory, bytes: shot.bytes, width: shot.width, height: shot.height})
    const at = yield* Clock.currentTimeMillis
    yield* db
      .insert(shots)
      .values({file, node, render, scale, digest: kept.digest, at})
      .onConflictDoNothing()
      .pipe(Effect.mapError(storeFailed))
    return kept.digest
  })
