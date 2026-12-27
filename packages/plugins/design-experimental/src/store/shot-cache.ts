import {and, desc, eq, isNotNull, isNull} from 'drizzle-orm'
import {Effect, FileSystem} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {FigmaNode} from '../figma/figma-schema.js'
import {ShotProducerSchema, type Shot} from '../model/shot.js'
import type {DesignRef} from '../tools/schemas.js'
import {keepImage, readImage} from './images.js'
import {storeFailed, type StoreDatabase} from './database.js'
import {assets, designs} from './store-schema.js'

export type ShotRead =
  | {readonly state: 'held'; readonly shot: Shot; readonly digest: string}
  | {readonly state: 'unheld'; readonly why: string}

const EXPORT_ROLE = 'design'

const ONE_ROW = 1

const READS_SEARCHED = 8

const NO_ROW = 'no asset names this file, node, render and scale'

const holds = (node: FigmaNode, id: string): boolean =>
  node.id === id || (node.children ?? []).some((child) => holds(child, id))

const covers = (
  document: {readonly nodes: Readonly<Record<string, {readonly document: FigmaNode} | null>>},
  id: string,
) => Object.values(document.nodes).some((read) => read !== null && holds(read.document, id))

export const readRenderKey = (input: {
  readonly db: StoreDatabase
  readonly ref: DesignRef
}): Effect.Effect<string | null, DesignError> =>
  Effect.gen(function* () {
    const {db, ref} = input
    const rows = yield* db
      .select({node: designs.node, render: designs.render, document: designs.document, at: designs.at})
      .from(designs)
      .where(and(eq(designs.file, ref.file), isNotNull(designs.render), isNotNull(designs.document)))
      .orderBy(desc(designs.at))
      .limit(READS_SEARCHED)
      .pipe(Effect.mapError(storeFailed))
    const stating = rows.filter(
      (row) => row.node === ref.node || (row.document !== null && covers(row.document, ref.node)),
    )
    const newest = stating[0]
    if (newest === undefined) return null
    const named = stating.find((row) => row.at === newest.at && row.node === ref.node)
    return (named ?? newest).render
  })

export const readShot = (input: {
  readonly db: StoreDatabase
  readonly directory: string
  readonly file: string
  readonly node: string
  readonly render: string
  readonly scale: number
}): Effect.Effect<ShotRead, DesignError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const {db, directory, file, node, render, scale} = input
    const rows = yield* db
      .select({digest: assets.digest, producer: assets.producer})
      .from(assets)
      .where(
        and(
          eq(assets.file, file),
          eq(assets.node, node),
          eq(assets.render, render),
          eq(assets.scale, scale),
          isNull(assets.reclaimed),
        ),
      )
      .limit(ONE_ROW)
      .pipe(Effect.mapError(storeFailed))
    const row = rows[0]
    if (row === undefined) return {state: 'unheld', why: NO_ROW}
    const read = yield* readImage({db, directory, digest: row.digest})
    if (read.state === 'unread') return {state: 'unheld', why: read.why}
    return {
      state: 'held',
      shot: {
        producer: ShotProducerSchema.safeParse(row.producer).data ?? 'unknown',
        bytes: read.bytes,
        width: read.ref.width,
        height: read.ref.height,
        scale,
      },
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
    const kept = yield* keepImage({
      db,
      directory,
      bytes: shot.bytes,
      width: shot.width,
      height: shot.height,
      name: {of: 'export', producer: shot.producer, role: EXPORT_ROLE, file, node, render, scale},
    })
    return kept.digest
  })
