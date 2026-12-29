import {Log} from '@conciv/backend-plugin-api/effect'
import {Clock, Effect, Result} from 'effect'
import {and, desc, eq, isNotNull, isNull} from 'drizzle-orm'
import type {DesignError} from '../errors/errors.js'
import {FIGMA_META_CALL, FIGMA_REST_DESIGN_SOURCE, type FigmaApi} from '../figma/figma-api.js'
import type {FigmaNodesDocument} from '../figma/figma-schema.js'
import {FACTS_THE_STORE_SUPPLIES, pickFrame, pickStyleNames, readFilledTree, readFomTree} from '../figma/fom-reader.js'
import type {FomNode} from '../model/nodes.js'
import {
  DOCUMENT_SOURCES,
  freshlyRead,
  JUST_READ,
  READER_FORMAT,
  keepServed,
  keepUnread,
  keepUnreached,
  NOTHING_UNREACHED,
  NOTHING_UNREAD,
  type Served,
  type Tree,
  type Unread,
  type Unreached,
} from '../model/tree.js'
import type {DesignRef} from '../tools/schemas.js'
import type {StoreDatabase} from './database.js'
import {designs} from './store-schema.js'

const VERSION_DESIGN_SOURCE = 'the Figma version call'

const FACTS_DESIGN_SOURCE = 'the design read'

const STORE_DESIGN_SOURCE = 'the design the store held'

const RECLAIMED = 'it was reclaimed by the sweep at'

const NOTHING_MISSED = 0

const cameBackShort = (said: Unread): boolean => said.how !== 'uncarried'

const namedNodes = (said: Unread): readonly string[] | undefined => ('nodes' in said ? said.nodes : undefined)

const stillShort = (input: {
  readonly said: Unread
  readonly live: Tree<FomNode>
  readonly stored: Tree<FomNode>
}): readonly Unread[] => {
  const {live, said, stored} = input
  const supplies = said.facts.every((fact) => FACTS_THE_STORE_SUPPLIES.includes(fact))
  const named = namedNodes(said) ?? Object.keys(live.byKey)
  const short = named.filter((key) => !supplies || stored.byKey[key] === undefined)
  if (short.length === NOTHING_MISSED) return []
  return ['nodes' in said ? {...said, nodes: short} : said]
}

const UNVERSIONED = `${VERSION_DESIGN_SOURCE} ${FIGMA_META_CALL} did not answer, so the design the store already held was served without a version check rather than read again; pass reread to drop the held design and read the design source again`

const UNNAMED = `${VERSION_DESIGN_SOURCE} ${FIGMA_META_CALL} answered and named no version, so the design the store already held was served without a version check rather than read again; pass reread to drop the held design and read the design source again`

const UNSUPPLEMENTED =
  'the facts the read came back without were taken from the design the store already held, and no version call was made of that one'

const REFUSED_REREAD =
  'the caller asked for the design to be read again and it refused, so the design the store already held answered instead and nothing the store held was dropped'

const REFUSED_REFRESH =
  'the design the store holds stands at another version and the read that would have replaced it refused, so the held design answered instead'

export type ServedDesign = {
  readonly document: FigmaNodesDocument
  readonly unreached: readonly Unreached[]
  readonly served: Served
}

type DesignKey = {readonly file: string; readonly node: string}

type HeldDesign = Pick<typeof designs.$inferSelect, 'version' | 'at' | 'designSource' | 'readerFormat'> & {
  readonly document: FigmaNodesDocument
}

const FRESHLY_READ = freshlyRead(FIGMA_REST_DESIGN_SOURCE)

const readerStatus = (format: number | null): Served['readerStatus'] => {
  if (format === null) return 'unknown'
  if (format === READER_FORMAT) return 'current'
  return format < READER_FORMAT ? 'older' : 'newer'
}

const whyUnchecked = (asked: Result.Result<string | null, DesignError>): string | null => {
  if (Result.isFailure(asked)) return `${UNVERSIONED}: ${asked.failure.message}`
  return asked.success === null ? UNNAMED : null
}

const agedBy = (held: HeldDesign, now: number, unchecked: string | null): Served => ({
  designSource: held.designSource ?? DOCUMENT_SOURCES.unknown,
  readerFormat: held.readerFormat ?? 'unknown',
  readerStatus: readerStatus(held.readerFormat),
  ...(unchecked === null ? {read: 'stored'} : {read: 'unchecked', why: unchecked}),
  age: Math.max(JUST_READ, now - held.at),
})

const readDesignAtVersion = (db: StoreDatabase, ref: DesignKey, version: string): Effect.Effect<HeldDesign | null> =>
  Effect.gen(function* () {
    const rows = yield* db
      .select()
      .from(designs)
      .where(
        and(
          eq(designs.file, ref.file),
          eq(designs.node, ref.node),
          eq(designs.version, version),
          isNotNull(designs.document),
        ),
      )
      .limit(1)
      .pipe(Effect.orElseSucceed(() => []))
    const [row] = rows
    return row === undefined || row.document === null ? null : {...row, document: row.document}
  })

const readNewestDesign = (db: StoreDatabase, ref: DesignKey): Effect.Effect<HeldDesign | null> =>
  Effect.gen(function* () {
    const rows = yield* db
      .select()
      .from(designs)
      .where(and(eq(designs.file, ref.file), eq(designs.node, ref.node), isNotNull(designs.document)))
      .orderBy(desc(designs.at))
      .limit(1)
      .pipe(Effect.orElseSucceed(() => []))
    const [row] = rows
    return row === undefined || row.document === null ? null : {...row, document: row.document}
  })

const readReclaimedDesign = (db: StoreDatabase, ref: DesignKey): Effect.Effect<number | null> =>
  Effect.gen(function* () {
    const rows = yield* db
      .select({reclaimed: designs.reclaimed})
      .from(designs)
      .where(and(eq(designs.file, ref.file), eq(designs.node, ref.node), isNotNull(designs.reclaimed)))
      .orderBy(desc(designs.reclaimed))
      .limit(1)
      .pipe(Effect.orElseSucceed(() => []))
    return rows[0]?.reclaimed ?? null
  })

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
      .values({
        file: ref.file,
        node: ref.node,
        version,
        render,
        document,
        designSource: FRESHLY_READ.designSource,
        readerFormat: READER_FORMAT,
        reclaimed: null,
        at,
      })
      .pipe(Effect.orElseSucceed(() => undefined))
  })

const heldAfterRefusal = (input: {
  readonly ref: DesignKey
  readonly kept: HeldDesign
  readonly reread: boolean
  readonly unchecked: string | null
  readonly cause: DesignError
}): Effect.Effect<ServedDesign> =>
  Effect.gen(function* keepWhatTheStoreHolds() {
    const {cause, kept, ref} = input
    const now = yield* Clock.currentTimeMillis
    yield* Log.warn(
      'the design could not be read again, so the design the store still holds answered and the caller is left no worse than before',
      {file: ref.file, node: ref.node, reread: input.reread, age: now - kept.at, cause: cause.message},
    )
    const said = input.reread ? REFUSED_REREAD : REFUSED_REFRESH
    return {
      document: kept.document,
      unreached: [{designSource: FACTS_DESIGN_SOURCE, reason: `${said}: ${cause.message}`}],
      served: agedBy(kept, now, input.unchecked),
    }
  })

export const readDesignThroughStore = (input: {
  readonly api: FigmaApi
  readonly db: StoreDatabase
  readonly ref: DesignRef
  readonly reread?: boolean
}): Effect.Effect<ServedDesign, DesignError> =>
  Effect.gen(function* readThroughStore() {
    const {api, db, ref} = input
    const asked = yield* Effect.result(api.version(ref))
    const version = Result.isFailure(asked) ? null : asked.success
    const unchecked = whyUnchecked(asked)
    const kept = version === null ? yield* readNewestDesign(db, ref) : yield* readDesignAtVersion(db, ref, version)
    const held = input.reread === true ? null : kept
    if (held !== null && version !== null && held.version === version) {
      const now = yield* Clock.currentTimeMillis
      return {document: held.document, unreached: NOTHING_UNREACHED, served: agedBy(held, now, null)}
    }
    if (held !== null && unchecked !== null) {
      const now = yield* Clock.currentTimeMillis
      yield* Log.warn('the design store served a design whose version could not be read', {
        file: ref.file,
        node: ref.node,
        age: now - held.at,
        why: unchecked,
      })
      return {document: held.document, unreached: NOTHING_UNREACHED, served: agedBy(held, now, unchecked)}
    }
    if (input.reread === true && kept !== null)
      yield* Log.info(
        'the caller asked for the design to be read again, so the design the store holds is replaced only once a fresh read answers',
        {file: ref.file, node: ref.node, version},
      )
    const reclaimed = kept === null ? yield* readReclaimedDesign(db, ref) : null
    const reading = yield* Effect.result(api.nodes(ref))
    if (Result.isFailure(reading))
      return kept === null
        ? yield* Effect.fail(reading.failure)
        : yield* heldAfterRefusal({ref, kept, reread: input.reread === true, unchecked, cause: reading.failure})
    const read = reading.success
    yield* keepCachedDesign({db, ref, document: read.document, render: read.render, version})
    if (reclaimed !== null)
      yield* Log.info('the design the store held was reclaimed by the sweep, so Figma was read again', {
        file: ref.file,
        node: ref.node,
        reclaimed,
      })
    return {
      document: read.document,
      unreached:
        reclaimed === null
          ? NOTHING_UNREACHED
          : [{designSource: STORE_DESIGN_SOURCE, reason: `${RECLAIMED} ${String(reclaimed)}`}],
      served: FRESHLY_READ,
    }
  })

const suppliedFacts = (missed: readonly Unread[], short: readonly Unread[]): readonly string[] => {
  const stillMissing = new Set(short.flatMap((one) => one.facts))
  return [...new Set(missed.flatMap((one) => one.facts))].filter((fact) => !stillMissing.has(fact))
}

const suppliedByStore = (supplied: readonly string[], reason: string): readonly Unreached[] =>
  supplied.length === NOTHING_MISSED
    ? NOTHING_UNREACHED
    : [
        {
          designSource: FACTS_DESIGN_SOURCE,
          reason: `${reason}; the design the store already held supplied ${supplied.join(', ')}`,
        },
      ]

const withSupplement = (
  served: Served | undefined,
  input: {held: HeldDesign; supplied: readonly string[]; now: number},
) =>
  served === undefined || input.supplied.length === NOTHING_MISSED
    ? served
    : {...served, supplement: agedBy(input.held, input.now, UNSUPPLEMENTED)}

export const readFilledDesign = (input: {
  readonly db: StoreDatabase
  readonly ref: DesignRef
  readonly tree: Tree<FomNode>
}): Effect.Effect<Tree<FomNode>> =>
  Effect.gen(function* () {
    const {db, ref, tree} = input
    const said = tree.unread ?? NOTHING_UNREAD
    const missed = said.filter(cameBackShort)
    const standing = said.filter((one) => !cameBackShort(one))
    const reason = missed.map((one) => one.reason).join('; ')
    if (missed.length === NOTHING_MISSED) return tree
    const held = yield* readNewestDesign(db, ref)
    if (held === null) {
      const reclaimed = yield* readReclaimedDesign(db, ref)
      if (reclaimed === null) return tree
      return keepUnreached(tree, [{designSource: STORE_DESIGN_SOURCE, reason: `${RECLAIMED} ${String(reclaimed)}`}])
    }
    if (held.document.nodes[ref.node] === undefined) return tree
    const frame = pickFrame(held.document, ref.node)
    if (frame === null) return tree
    const stored = yield* Effect.try(() => readFomTree(frame, pickStyleNames(held.document, ref.node))).pipe(
      Effect.orElseSucceed(() => null),
    )
    if (stored === null) return tree
    const filled = missed.reduce(
      (carried, one) => readFilledTree({live: carried, stored, facts: one.facts, nodes: namedNodes(one)}),
      tree,
    )
    const short = missed.flatMap((one) => stillShort({said: one, live: tree, stored}))
    const supplied = suppliedFacts(missed, short)
    yield* Log.info('a design read came back without facts the store already held, which supplied them', {
      file: ref.file,
      node: ref.node,
      supplied,
      short: short.flatMap((one) => one.facts),
      reason,
    })
    const sourced = keepUnreached(filled, [
      ...(tree.unreached ?? NOTHING_UNREACHED),
      ...suppliedByStore(supplied, reason),
    ])
    const served = withSupplement(tree.served, {held, supplied, now: yield* Clock.currentTimeMillis})
    return keepServed(keepUnread(sourced, [...standing, ...short]), served)
  })
