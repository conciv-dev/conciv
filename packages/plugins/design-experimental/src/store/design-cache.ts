import {Log} from '@conciv/backend-plugin-api/effect'
import {Clock, Effect, Result} from 'effect'
import {and, desc, eq, isNull} from 'drizzle-orm'
import type {DesignError} from '../errors/errors.js'
import type {FigmaApi} from '../figma/figma-api.js'
import type {FigmaNodesDocument} from '../figma/figma-schema.js'
import {pickFrame, readFilledTree, readFomTree} from '../figma/fom-reader.js'
import type {FomNode} from '../model/nodes.js'
import {keepUnreached, NOTHING_UNREACHED, type Tree, type Unreached} from '../model/tree.js'
import type {DesignRef} from '../tools/schemas.js'
import type {StoreDatabase} from './mapping-store.js'
import {designs} from './store-schema.js'

export const VERSION_DOOR = 'the Figma version call'

export const FACTS_DOOR = 'the design read'

const UNVERSIONED =
  'it did not answer, so the design the store already held was served without a version check rather than read again'

export type ServedDesign = {
  readonly document: FigmaNodesDocument
  readonly unreached: readonly Unreached[]
}

type DesignKey = {readonly file: string; readonly node: string}

type HeldDesign = {readonly document: FigmaNodesDocument; readonly version: string | null}

const readDesignAtVersion = (db: StoreDatabase, ref: DesignKey, version: string): Effect.Effect<HeldDesign | null> =>
  Effect.gen(function* () {
    const rows = yield* db
      .select()
      .from(designs)
      .where(and(eq(designs.file, ref.file), eq(designs.node, ref.node), eq(designs.version, version)))
      .limit(1)
      .pipe(Effect.orElseSucceed(() => []))
    const [row] = rows
    return row === undefined ? null : {document: row.document, version: row.version}
  })

const readNewestDesign = (db: StoreDatabase, ref: DesignKey): Effect.Effect<HeldDesign | null> =>
  Effect.gen(function* () {
    const rows = yield* db
      .select()
      .from(designs)
      .where(and(eq(designs.file, ref.file), eq(designs.node, ref.node)))
      .orderBy(desc(designs.at))
      .limit(1)
      .pipe(Effect.orElseSucceed(() => []))
    const [row] = rows
    return row === undefined ? null : {document: row.document, version: row.version}
  })

export const readStoredDesign = (input: {
  readonly db: StoreDatabase
  readonly ref: DesignRef
}): Effect.Effect<FigmaNodesDocument | null> =>
  Effect.map(readNewestDesign(input.db, input.ref), (held) => held?.document ?? null)

const keepCachedDesign = (input: {
  readonly db: StoreDatabase
  readonly ref: DesignKey
  readonly document: FigmaNodesDocument
  readonly version: string | null
  readonly render: string | null
}): Effect.Effect<void> =>
  Effect.gen(function* () {
    const at = yield* Clock.currentTimeMillis
    const {db, ref, document, render, version} = input
    const sameDesign = and(
      eq(designs.file, ref.file),
      eq(designs.node, ref.node),
      version === null ? isNull(designs.version) : eq(designs.version, version),
    )
    yield* db
      .delete(designs)
      .where(sameDesign)
      .pipe(Effect.orElseSucceed(() => undefined))
    yield* db
      .insert(designs)
      .values({file: ref.file, node: ref.node, version, render, document, at})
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
    const held = version === null ? yield* readNewestDesign(db, ref) : yield* readDesignAtVersion(db, ref, version)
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
    const read = yield* api.nodes(ref)
    yield* keepCachedDesign({db, ref, document: read.document, render: read.render, version})
    return {document: read.document, unreached: NOTHING_UNREACHED}
  })

export const readFilledDesign = (input: {
  readonly db: StoreDatabase
  readonly ref: DesignRef
  readonly tree: Tree<FomNode>
}): Effect.Effect<Tree<FomNode>> =>
  Effect.gen(function* () {
    const {db, ref, tree} = input
    const {unread} = tree
    if (unread === undefined) return tree
    const held = yield* readNewestDesign(db, ref)
    if (held === null) return tree
    if (held.document.nodes[ref.node] === undefined) return tree
    const frame = pickFrame(held.document, ref.node)
    if (frame === null) return tree
    const stored = yield* Effect.try(() => readFomTree(frame)).pipe(Effect.orElseSucceed(() => null))
    if (stored === null) return tree
    const filled = readFilledTree({live: tree, stored, facts: unread.facts})
    yield* Log.info('a design read came back without facts the store already held, which supplied them', {
      file: ref.file,
      node: ref.node,
      facts: unread.facts,
      reason: unread.reason,
    })
    return keepUnreached(filled, [
      ...(tree.unreached ?? NOTHING_UNREACHED),
      {
        door: FACTS_DOOR,
        reason: `${unread.reason}; the design the store already held supplied ${unread.facts.join(', ')}`,
      },
    ])
  })
