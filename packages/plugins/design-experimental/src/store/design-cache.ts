import {Log} from '@conciv/backend-plugin-api/effect'
import {Clock, Effect, Result} from 'effect'
import {and, eq} from 'drizzle-orm'
import type {DesignError} from '../errors/errors.js'
import type {FigmaApi} from '../figma/figma-api.js'
import type {FigmaNodesDocument} from '../figma/figma-schema.js'
import {NOTHING_UNREACHED, type Unreached} from '../model/tree.js'
import type {DesignRef} from '../tools/schemas.js'
import type {StoreDatabase} from './mapping-store.js'
import {designs} from './store-schema.js'

export const VERSION_DOOR = 'the Figma version call'

const UNVERSIONED =
  'it did not answer, so the design the store already held was served without a version check rather than read again'

export type ServedDesign = {
  readonly document: FigmaNodesDocument
  readonly unreached: readonly Unreached[]
}

type DesignKey = {readonly file: string; readonly node: string}

type HeldDesign = {readonly document: FigmaNodesDocument; readonly version: string | null}

const readCachedDesign = (db: StoreDatabase, ref: DesignKey): Effect.Effect<HeldDesign | null> =>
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

const keepCachedDesign = (input: {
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

export const readDesignThroughStore = (input: {
  readonly api: FigmaApi
  readonly db: StoreDatabase
  readonly ref: DesignRef
}): Effect.Effect<ServedDesign, DesignError> =>
  Effect.gen(function* () {
    const {api, db, ref} = input
    const asked = yield* Effect.result(api.version(ref))
    const version = Result.isFailure(asked) ? null : asked.success
    const held = yield* readCachedDesign(db, ref)
    if (held !== null && version !== null && held.version === version)
      return {document: held.document, unreached: NOTHING_UNREACHED}
    if (held !== null && Result.isFailure(asked)) {
      yield* Log.warn('the design store served a design whose version could not be read', {
        file: ref.file,
        node: ref.node,
        cause: asked.failure,
      })
      return {document: held.document, unreached: [{door: VERSION_DOOR, reason: UNVERSIONED}]}
    }
    const document = yield* api.nodes(ref)
    yield* keepCachedDesign({db, ref, document, version})
    return {document, unreached: NOTHING_UNREACHED}
  })
