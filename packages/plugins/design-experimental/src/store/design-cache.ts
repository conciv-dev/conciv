import {Clock, Effect} from 'effect'
import {and, eq} from 'drizzle-orm'
import type {FigmaNodesDocument} from '../figma/figma-schema.js'
import type {StoreDatabase} from './mapping-store.js'
import {designs} from './store-schema.js'

export type DesignKey = {readonly file: string; readonly node: string}

export type HeldDesign = {readonly document: FigmaNodesDocument; readonly version: string | null}

export const readCachedDesign = (db: StoreDatabase, ref: DesignKey): Effect.Effect<HeldDesign | null> =>
  Effect.gen(function* () {
    const rows = yield* db
      .select()
      .from(designs)
      .where(and(eq(designs.file, ref.file), eq(designs.node, ref.node)))
      .limit(1)
      .pipe(Effect.orElseSucceed(() => []))
    const [row] = rows
    return row === undefined ? null : {document: row.document, version: row.version}
  })

export const keepCachedDesign = (input: {
  readonly db: StoreDatabase
  readonly ref: DesignKey
  readonly document: FigmaNodesDocument
  readonly version: string | null
}): Effect.Effect<void> =>
  Effect.gen(function* () {
    const at = yield* Clock.currentTimeMillis
    const {version} = input
    yield* input.db
      .insert(designs)
      .values({file: input.ref.file, node: input.ref.node, version, document: input.document, at})
      .onConflictDoUpdate({target: [designs.file, designs.node], set: {document: input.document, version, at}})
      .pipe(Effect.orElseSucceed(() => undefined))
  })
