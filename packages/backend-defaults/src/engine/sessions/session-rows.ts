import {Effect} from 'effect'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {and, desc, eq, getTableColumns, inArray, isNull, lt, max, ne, notExists, or, sql} from 'drizzle-orm'
import {filterAsync, keyBy, mapValues, uniqBy} from 'es-toolkit'
import {z} from 'zod'
import type {SessionHit, SessionMeta} from '@conciv/protocol'
import type {
  HarnessSessionId,
  NativeSessionRef,
  PermissionRule,
  SessionId,
  SessionMetadata,
  SessionRecord,
  SessionRecordInput,
} from '@conciv/types/chat-types'
import {
  HarnessSessionId as HarnessSessionIdSchema,
  isSessionId,
  PermissionRuleSchema,
  SessionId as SessionIdSchema,
  SessionRecordSchema,
} from '@conciv/types/chat-types'
import type {
  HarnessListCursor,
  HarnessListPage,
  HarnessSessionMeta,
  HarnessSessionPage,
} from '@conciv/types/harness-types'
import {SessionId as SessionIdMaker} from '@conciv/protocol/schema/session-id'
import {anchorKey, chatMetadata, chatRuns, TRANSCRIPT_NAMESPACE} from '../../db/run-schema.js'
import {drafts, markers} from '../../db/schema.js'
import {MarkerId} from '../../marker-id.js'
import type {UsageSnapshot} from '@conciv/types/usage-types'
import {sessions} from '@conciv/backend-app-api/core/session/sql'
import type {ConcivDb, RowStore} from '../../db/connection.js'
import {realpathOrSelf, sameCwd} from '@conciv/harness/cwd'
import {pageAfter} from '@conciv/harness/page'
import type {EngineRuntime} from '../lib/logging.js'
import {engineRuntimeErrors} from '@conciv/errors'
import {Log} from '@internal/log'

export type RowScope = RowStore & {
  harnessKind: string
  cwd: string
  publishCreated: (born: SessionRecord) => Promise<void>
  ids: Maker
}

const sessionColumns = {...getTableColumns(sessions), permissions: sql<string | null>`${sessions.permissions}`}

type StoredSessionRow = {permissions: string | null}

type StoredRulesField = {permissions: PermissionRule[] | null}

export type StoredRules = {readable: true; rules: PermissionRule[] | null} | {readable: false}

const StoredRulesSchema = z.array(PermissionRuleSchema)

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function decodeStoredRules(text: string | null): StoredRules {
  if (text === null) return {readable: true, rules: null}
  const rules = StoredRulesSchema.safeParse(parsedJson(text))
  return rules.success ? {readable: true, rules: rules.data} : {readable: false}
}

function withReadablePermissions<Row extends StoredSessionRow>(row: Row): Omit<Row, 'permissions'> & StoredRulesField {
  const stored = decodeStoredRules(row.permissions)
  return {...row, permissions: stored.readable ? stored.rules : null}
}

function sessionRecord(row: StoredSessionRow): SessionRecord {
  return SessionRecordSchema.parse(withReadablePermissions(row))
}

export function storedSessionRules(db: ConcivDb, id: SessionId) {
  return db
    .select({permissions: sessionColumns.permissions})
    .from(sessions)
    .where(eq(sessions.id, id))
    .get()
    .pipe(Effect.map((row) => (row === undefined ? null : decodeStoredRules(row.permissions))))
}

export async function rowById(store: RowStore, id: SessionId): Promise<SessionRecord | null> {
  const rows = await store.run(store.db.select(sessionColumns).from(sessions).where(eq(sessions.id, id)))
  return rows[0] ? sessionRecord(rows[0]) : null
}

export async function currentRow(store: RowStore, id: SessionId): Promise<SessionRecord | null> {
  const row = await store.run(store.db.select(sessionColumns).from(sessions).where(eq(sessions.id, id)).get())
  return row === undefined ? null : sessionRecord(row)
}

export async function rowByNativeRef(store: RowStore, ref: NativeSessionRef): Promise<SessionRecord | null> {
  const rows = await store.run(
    store.db
      .select(sessionColumns)
      .from(sessions)
      .where(
        and(
          eq(sessions.harnessKind, ref.harnessKind),
          eq(sessions.cwd, ref.cwd),
          eq(sessions.harnessSessionId, ref.nativeId),
        ),
      ),
  )
  return rows[0] ? sessionRecord(rows[0]) : null
}

export type FreshRowInput = Omit<SessionRecordInput, 'createdAt' | 'updatedAt'>

function freshRecord(input: FreshRowInput): SessionRecord {
  const now = Date.now()
  return SessionRecordSchema.parse({...input, createdAt: now, updatedAt: now})
}

async function insertBorn(scope: RowScope, record: SessionRecord): Promise<void> {
  const born = await scope.run(
    scope.db
      .insert(sessions)
      .values(record)
      .onConflictDoNothing({target: [sessions.harnessKind, sessions.cwd, sessions.harnessSessionId]})
      .returning({id: sessions.id}),
  )
  if (born.length > 0) await scope.publishCreated(record)
}

export async function createRow(scope: RowScope, input: FreshRowInput): Promise<SessionRecord> {
  const record = freshRecord(input)
  await insertBorn(scope, record)
  return record
}

async function claimNativeRow(
  scope: RowScope,
  ref: NativeSessionRef,
  origin: 'agent' | 'external',
): Promise<SessionRecord> {
  const now = Date.now()
  const record = SessionRecordSchema.parse({
    id: SessionIdMaker.create(scope.ids),
    harnessSessionId: ref.nativeId,
    harnessKind: ref.harnessKind,
    origin,
    title: null,
    model: null,
    usage: null,
    cwd: ref.cwd,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  })
  await insertBorn(scope, record)
  const settled = await rowByNativeRef(scope, ref)
  if (settled === null) throw engineRuntimeErrors.NATIVE_ROW_VANISHED({nativeId: ref.nativeId})
  return settled
}

export const nativeIdFor = async (store: RowStore, id: SessionId): Promise<HarnessSessionId | null> =>
  (await rowById(store, id))?.harnessSessionId ?? null

export async function recordNativeId(
  store: RowStore,
  id: SessionId,
  harnessKind: string,
  nativeId: HarnessSessionId,
): Promise<void> {
  await store.run(
    store.db
      .update(sessions)
      .set({harnessSessionId: nativeId, updatedAt: Date.now()})
      .where(and(eq(sessions.id, id), eq(sessions.harnessKind, harnessKind))),
  )
}

export async function ensureRow(scope: RowScope, id: SessionId): Promise<void> {
  if (await rowById(scope, id)) return
  await createRow(scope, {
    id,
    harnessSessionId: null,
    harnessKind: scope.harnessKind,
    origin: 'chat',
    title: null,
    model: null,
    usage: null,
    cwd: scope.cwd,
    deletedAt: null,
  })
}

const LATEST_ROW_WINDOW = 50

const cwdSpellings = (cwd: string): string[] => [...new Set([cwd, realpathOrSelf(cwd)])]

async function latestRow(scope: RowScope): Promise<SessionRecord | null> {
  const rows = await scope.run(
    scope.db
      .select(sessionColumns)
      .from(sessions)
      .where(
        and(isNull(sessions.deletedAt), eq(sessions.origin, 'chat'), inArray(sessions.cwd, cwdSpellings(scope.cwd))),
      )
      .orderBy(desc(sessions.updatedAt))
      .limit(LATEST_ROW_WINDOW),
  )
  const mine = rows.map(sessionRecord).find((row) => sameCwd(row.cwd, scope.cwd))
  return mine ?? null
}

export async function resolveRow(scope: RowScope, body: {id?: string}): Promise<{sessionId: SessionId} | null> {
  if (body.id && isSessionId(body.id)) {
    const existing = await rowById(scope, body.id)
    if (existing) return existing.deletedAt === null ? {sessionId: existing.id} : null
    await ensureRow(scope, body.id)
    return {sessionId: body.id}
  }
  const nativeId = HarnessSessionIdSchema.safeParse(body.id)
  if (nativeId.success) {
    const ref: NativeSessionRef = {harnessKind: scope.harnessKind, cwd: scope.cwd, nativeId: nativeId.data}
    const wrapped = await rowByNativeRef(scope, ref)
    if (wrapped) return wrapped.deletedAt === null ? {sessionId: wrapped.id} : null
    const claimed = await claimNativeRow(scope, ref, 'external')
    return {sessionId: claimed.id}
  }
  const latest = await latestRow(scope)
  if (latest) return {sessionId: latest.id}
  const minted = SessionIdMaker.create(scope.ids)
  await ensureRow(scope, minted)
  return {sessionId: minted}
}

export async function openNativeRow(scope: RowScope, ref: NativeSessionRef): Promise<{sessionId: SessionId} | null> {
  const existing = await rowByNativeRef(scope, ref)
  if (existing) return existing.deletedAt === null ? {sessionId: existing.id} : null
  const claimed = await claimNativeRow(scope, ref, 'external')
  return {sessionId: claimed.id}
}

export async function tombstoneRow(store: RowStore, id: SessionId): Promise<void> {
  await store.run(
    store.db.update(sessions).set({deletedAt: Date.now(), updatedAt: Date.now()}).where(eq(sessions.id, id)),
  )
}

export async function restoreRow(store: RowStore, id: SessionId): Promise<void> {
  await store.run(store.db.update(sessions).set({deletedAt: null, updatedAt: Date.now()}).where(eq(sessions.id, id)))
}

export async function setPermissions(store: RowStore, id: SessionId, rules: PermissionRule[]): Promise<void> {
  await store.run(store.db.update(sessions).set({permissions: rules, updatedAt: Date.now()}).where(eq(sessions.id, id)))
}

export async function setMetadata(store: RowStore, id: SessionId, metadata: SessionMetadata): Promise<void> {
  await store.run(store.db.update(sessions).set({metadata, updatedAt: Date.now()}).where(eq(sessions.id, id)))
}

export async function ensureAgentRow(scope: RowScope, nativeId: HarnessSessionId): Promise<SessionRecord> {
  const ref: NativeSessionRef = {harnessKind: scope.harnessKind, cwd: scope.cwd, nativeId}
  const existing = await rowByNativeRef(scope, ref)
  if (existing) return existing
  return claimNativeRow(scope, ref, 'agent')
}

export async function mintExternalRow(scope: RowScope): Promise<SessionId> {
  const created = await createRow(scope, {
    id: SessionIdMaker.create(scope.ids),
    harnessSessionId: null,
    harnessKind: scope.harnessKind,
    origin: 'external',
    title: null,
    model: null,
    usage: null,
    cwd: scope.cwd,
    deletedAt: null,
  })
  return created.id
}

export async function anonymousExternalRow(scope: RowScope): Promise<SessionId> {
  const rows = await scope.run(
    scope.db
      .select(sessionColumns)
      .from(sessions)
      .where(
        and(
          eq(sessions.origin, 'external'),
          eq(sessions.harnessKind, scope.harnessKind),
          isNull(sessions.harnessSessionId),
          isNull(sessions.deletedAt),
          inArray(sessions.cwd, cwdSpellings(scope.cwd)),
        ),
      )
      .orderBy(desc(sessions.createdAt))
      .limit(1),
  )
  const existing = rows[0]
  if (existing) return sessionRecord(existing).id
  return mintExternalRow(scope)
}

export async function recordActivity(store: RowStore, sessionId: SessionId, title: string, at: number): Promise<void> {
  await store.run(
    store.db
      .update(sessions)
      .set({
        updatedAt: sql`max(${sessions.updatedAt}, ${at})`,
        title: sql`coalesce(${sessions.title}, iif(${sessions.origin} = 'chat', ${title === '' ? null : title}, null))`,
      })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.deletedAt))),
  )
}

export async function sweepEmptyRows(store: RowStore): Promise<void> {
  await store.run(
    store.db.delete(sessions).where(
      and(
        inArray(sessions.origin, ['chat', 'external']),
        isNull(sessions.harnessSessionId),
        isNull(sessions.title),
        isNull(sessions.deletedAt),
        notExists(
          store.db
            .select({sessionId: drafts.sessionId})
            .from(drafts)
            .where(
              and(
                eq(drafts.sessionId, sessions.id),
                or(
                  ne(drafts.text, ''),
                  sql`json_array_length(${drafts.attachments}) > 0`,
                  sql`json_array_length(${drafts.items}) > 0`,
                ),
              ),
            ),
        ),
      ),
    ),
  )
}

const EARLIER_NATIVES_NAMESPACE = 'conciv.session.earlierNatives'

const EarlierNativesSchema = z.array(z.object({harnessKind: z.string(), nativeId: HarnessSessionIdSchema})).catch([])

export async function switchRowHarness(
  store: RowStore,
  id: SessionId,
  harnessKind: string,
  model: string | null,
): Promise<void> {
  await store.run(
    store.db.transaction((tx) =>
      Effect.gen(function* () {
        const outgoing = yield* tx
          .select({harnessKind: sessions.harnessKind, nativeId: sessions.harnessSessionId})
          .from(sessions)
          .where(eq(sessions.id, id))
          .get()
        if (outgoing?.nativeId) {
          const stored = yield* tx
            .select({valueJson: chatMetadata.valueJson})
            .from(chatMetadata)
            .where(and(eq(chatMetadata.namespace, EARLIER_NATIVES_NAMESPACE), eq(chatMetadata.key, id)))
            .get()
          const valueJson = [
            ...EarlierNativesSchema.parse(stored?.valueJson),
            {harnessKind: outgoing.harnessKind, nativeId: outgoing.nativeId},
          ]
          yield* tx
            .insert(chatMetadata)
            .values({namespace: EARLIER_NATIVES_NAMESPACE, key: id, valueJson})
            .onConflictDoUpdate({target: [chatMetadata.namespace, chatMetadata.key], set: {valueJson}})
        }
        yield* tx
          .update(sessions)
          .set({harnessKind, harnessSessionId: null, model, effort: null, updatedAt: Date.now()})
          .where(eq(sessions.id, id))
        yield* tx
          .delete(chatMetadata)
          .where(and(eq(chatMetadata.namespace, TRANSCRIPT_NAMESPACE), eq(chatMetadata.key, anchorKey(id))))
      }),
    ),
  )
}

export type Found = Pick<SessionHit, 'excerpt' | 'matched'>

export type NativePage = {harnessKind: string; page: HarnessSessionPage; found?: ReadonlyMap<string, Found>}

const NOT_FOUND: Found = {excerpt: null, matched: []}

type MetaContext = {
  store: RowStore
  running: ReadonlySet<string>
}

export type SessionListInput = MetaContext & {
  cwd: string
  publishCreated: RowScope['publishCreated']
  ids: Maker
  nativePages: NativePage[]
  page: HarnessListPage
  includeHidden: boolean
  search: string | null
  runtime: EngineRuntime
  transcriptExists: (row: SessionRecord) => Promise<boolean>
}

type NativeSession = {harnessKind: string; meta: HarnessSessionMeta; found: Found}

type PageEntry =
  | {kind: 'native'; native: NativeSession; cursor: HarnessListCursor}
  | {kind: 'row'; row: SessionRecord; cursor: HarnessListCursor}

type ListedSession = {row: SessionRecord; native: HarnessSessionMeta | undefined}

type ListedHit = ListedSession & {found: Found; preview: NativeSessionRef | null}

export async function listSessionMetas(
  input: SessionListInput,
): Promise<{sessions: Omit<SessionHit, 'resume'>[]; next: HarnessListCursor | null}> {
  const rows = await concivOnlyEntries(input)
  const frontier = sourcesFrontier([...input.nativePages.map(({page}) => page.next), rows.next])
  const entries = [...nativeEntries(input.nativePages), ...rows.entries]
  const covered = frontier === null ? entries : entries.filter((entry) => !olderThan(entry.cursor, frontier))
  const merged = pageAfter(covered, input.page, (entry) => entry.cursor)
  const listed = await listedSessions(merged.items, input)
  const lastRuns = await lastRunStarts(
    input.store,
    listed.map((session) => session.row.id),
  )
  return {
    sessions: listed.map((session) => ({
      ...rowMeta(session, input, lastRuns[session.row.id] ?? null),
      cwd: sameCwd(session.row.cwd, input.cwd) ? null : session.row.cwd,
      ...session.found,
      preview: session.preview,
    })),
    next: merged.next ?? frontier,
  }
}

export async function buildSessionMeta(context: MetaContext, session: ListedSession): Promise<SessionMeta> {
  const lastRuns = await lastRunStarts(context.store, [session.row.id])
  return rowMeta(session, context, lastRuns[session.row.id] ?? null)
}

async function lastRunStarts(store: RowStore, sessionIds: readonly string[]): Promise<Record<string, number>> {
  if (sessionIds.length === 0) return {}
  const newest = await store.run(
    store.db
      .select({threadId: chatRuns.threadId, startedAt: max(chatRuns.startedAt)})
      .from(chatRuns)
      .where(inArray(chatRuns.threadId, [...sessionIds]))
      .groupBy(chatRuns.threadId),
  )
  const started = newest.flatMap(({threadId, startedAt}) => (startedAt === null ? [] : [{threadId, startedAt}]))
  return mapValues(
    keyBy(started, (run) => run.threadId),
    (run) => run.startedAt,
  )
}

function nativeEntries(pages: NativePage[]): PageEntry[] {
  return pages.flatMap(({harnessKind, page, found}) =>
    page.sessions.map((meta): PageEntry => ({
      kind: 'native',
      native: {harnessKind, meta, found: found?.get(meta.id) ?? NOT_FOUND},
      cursor: {updatedAt: meta.updatedAt, id: meta.id},
    })),
  )
}

async function concivOnlyEntries(
  input: SessionListInput,
): Promise<{entries: PageEntry[]; next: HarnessListCursor | null}> {
  const after = input.page.after
  const rows = await input.store.run(
    input.store.db
      .select(sessionColumns)
      .from(sessions)
      .where(
        and(
          inArray(sessions.cwd, cwdSpellings(input.cwd)),
          input.includeHidden ? undefined : isNull(sessions.deletedAt),
          input.search === null ? undefined : sql`${sessions.title} like ${likePattern(input.search)} escape '\\'`,
          after === null
            ? undefined
            : or(
                lt(sessions.updatedAt, after.updatedAt),
                and(eq(sessions.updatedAt, after.updatedAt), lt(sessions.id, after.id)),
              ),
        ),
      )
      .orderBy(desc(sessions.updatedAt), desc(sessions.id))
      .limit(input.page.limit + 1),
  )
  const read = rowsInCwd(rows, input.cwd, input.runtime)
  const unlisted = await filterAsync(read, async (row) => !(await listedNatively(row, input)))
  const last = read.at(-1)
  return {
    entries: unlisted.map((row) => ({kind: 'row', row, cursor: {updatedAt: row.updatedAt, id: row.id}})),
    next: rows.length > input.page.limit && last !== undefined ? {updatedAt: last.updatedAt, id: last.id} : null,
  }
}

async function listedNatively(row: SessionRecord, input: SessionListInput): Promise<boolean> {
  const nativeId = row.harnessSessionId
  const page = input.nativePages.find(({harnessKind}) => harnessKind === row.harnessKind)?.page
  if (nativeId === null || page === undefined) return false
  return page.sessions.some((meta) => meta.id === nativeId) || input.transcriptExists(row)
}

function likePattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, (character) => `\\${character}`)}%`
}

async function listedSessions(entries: PageEntry[], input: SessionListInput): Promise<ListedHit[]> {
  const natives = entries.filter((entry) => entry.kind === 'native').map((entry) => entry.native)
  const current = await currentOwners(input, natives)
  const earlier = await earlierOwners(
    input,
    natives.filter((native) => !current.has(buildNativeKey(native))),
  )
  const listed = await Promise.all(
    entries.map((entry) =>
      entry.kind === 'row'
        ? {row: entry.row, native: undefined, found: NOT_FOUND, preview: readNativeRef(entry.row)}
        : listedNative(
            entry.native,
            input,
            current.get(buildNativeKey(entry.native)),
            earlier.get(buildNativeKey(entry.native)),
          ),
    ),
  )
  return uniqBy(
    listed.filter((session) => session !== null),
    (session) => session.row.id,
  )
}

function sourcesFrontier(cursors: (HarnessListCursor | null)[]): HarnessListCursor | null {
  return cursors
    .filter((cursor) => cursor !== null)
    .reduce<HarnessListCursor | null>(
      (newest, next) => (newest === null || olderThan(newest, next) ? next : newest),
      null,
    )
}

function olderThan(cursor: HarnessListCursor, other: HarnessListCursor): boolean {
  if (cursor.updatedAt !== other.updatedAt) return cursor.updatedAt < other.updatedAt
  return cursor.id < other.id
}

async function currentOwners(input: SessionListInput, natives: NativeSession[]): Promise<Map<string, SessionRecord>> {
  if (natives.length === 0) return new Map()
  const homes = resolveHomes(natives, input)
  const rows = await input.store.run(
    input.store.db
      .select(sessionColumns)
      .from(sessions)
      .where(
        inArray(
          sessions.harnessSessionId,
          natives.map(({meta}) => meta.id),
        ),
      ),
  )
  return new Map(
    validRows(SessionRecordSchema, rows.map(withReadablePermissions), 'a session row', input.runtime)
      .filter((row): row is SessionRecord & {harnessSessionId: HarnessSessionId} => row.harnessSessionId !== null)
      .map((row) => [nativeKey(row.harnessKind, row.harnessSessionId), row] as const)
      .filter(([key, row]) => sameCwd(row.cwd, homes[key] ?? input.cwd)),
  )
}

const EarlierOwnerSchema = z.object({
  ownerId: SessionIdSchema,
  harnessKind: z.string(),
  nativeId: HarnessSessionIdSchema,
})

async function earlierOwners(input: SessionListInput, natives: NativeSession[]): Promise<Map<string, SessionRecord>> {
  if (natives.length === 0) return new Map()
  const wanted = new Set(natives.map(buildNativeKey))
  const nativeId = sql`json_extract(earlier.value, '$.nativeId')`
  const found = await input.store.run(
    input.store.db.all(
      sql`select ${chatMetadata.key} as ownerId, json_extract(earlier.value, '$.harnessKind') as harnessKind, ${nativeId} as nativeId from ${chatMetadata}, json_each(${chatMetadata.valueJson}) as earlier where ${eq(chatMetadata.namespace, EARLIER_NATIVES_NAMESPACE)} and ${inArray(
        nativeId,
        natives.map(({meta}) => meta.id),
      )}`,
    ),
  )
  const claims = validRows(EarlierOwnerSchema, found, 'an earlier native session claim', input.runtime).filter(
    (claim) => wanted.has(nativeKey(claim.harnessKind, claim.nativeId)),
  )
  if (claims.length === 0) return new Map()
  const ownerRows = await input.store.run(
    input.store.db
      .select(sessionColumns)
      .from(sessions)
      .where(
        inArray(
          sessions.id,
          claims.map(({ownerId}) => ownerId),
        ),
      ),
  )
  const owners = validRows(SessionRecordSchema, ownerRows.map(withReadablePermissions), 'a session row', input.runtime)
  const homes = resolveHomes(natives, input)
  const ownerById = keyBy(owners, (owner) => owner.id)
  const owned = claims
    .map((claim) => ({key: nativeKey(claim.harnessKind, claim.nativeId), owner: ownerById[claim.ownerId]}))
    .filter(
      (entry): entry is {key: string; owner: SessionRecord} =>
        entry.owner !== undefined && sameCwd(entry.owner.cwd, homes[entry.key] ?? input.cwd),
    )
  return new Map(owned.map(({key, owner}) => [key, owner]))
}

async function listedNative(
  native: NativeSession,
  input: SessionListInput,
  owner: SessionRecord | undefined,
  earlierOwner: SessionRecord | undefined,
): Promise<ListedHit | null> {
  const preview = {harnessKind: native.harnessKind, cwd: resolveHome(native, input), nativeId: native.meta.id}
  if (owner) return isListed(owner, input) ? {row: owner, native: native.meta, found: native.found, preview} : null
  if (earlierOwner) {
    if (!isListed(earlierOwner, input) || input.search === null) return null
    return {row: earlierOwner, native: undefined, found: native.found, preview}
  }
  const row = await materializedRow(native, input)
  return row === null ? null : {row, native: native.meta, found: native.found, preview}
}

function isListed(row: SessionRecord, input: SessionListInput): boolean {
  return row.deletedAt === null || input.includeHidden
}

async function materializedRow(native: NativeSession, input: SessionListInput): Promise<SessionRecord | null> {
  const cwd = resolveHome(native, input)
  const scope: RowScope = {
    ...input.store,
    harnessKind: native.harnessKind,
    cwd,
    publishCreated: input.publishCreated,
    ids: input.ids,
  }
  const opened = await openNativeRow(scope, {
    harnessKind: native.harnessKind,
    cwd,
    nativeId: native.meta.id,
  })
  if (opened === null) return null
  const row = await rowById(input.store, opened.sessionId)
  if (row === null) throw engineRuntimeErrors.LISTED_ROW_VANISHED({sessionId: opened.sessionId})
  return row
}

function resolveHome(native: NativeSession, input: SessionListInput): string {
  return input.search !== null && !sameCwd(native.meta.cwd, input.cwd) ? native.meta.cwd : input.cwd
}

function resolveHomes(natives: NativeSession[], input: SessionListInput): Record<string, string> {
  return mapValues(keyBy(natives, buildNativeKey), (native) => resolveHome(native, input))
}

function rowsInCwd(rows: StoredSessionRow[], cwd: string, runtime: EngineRuntime): SessionRecord[] {
  return validRows(SessionRecordSchema, rows.map(withReadablePermissions), 'a session row', runtime).filter((row) =>
    sameCwd(row.cwd, cwd),
  )
}

function validRows<T>(schema: z.ZodType<T>, rows: unknown[], what: string, runtime: EngineRuntime): T[] {
  return rows
    .map((row) => schema.safeParse(row))
    .filter((parsed) => {
      if (!parsed.success)
        void runtime.runUnit(
          'sessions.list',
          Log.error('[core] a row failed its schema and is left out of the listing', {what, cause: parsed.error}),
        )
      return parsed.success
    })
    .map((parsed) => parsed.data)
}

const buildNativeKey = (native: NativeSession): string => nativeKey(native.harnessKind, native.meta.id)

const nativeKey = (harnessKind: string, nativeId: string): string => JSON.stringify([harnessKind, nativeId])

function rowMeta(session: ListedSession, context: MetaContext, lastRunAt: number | null): SessionMeta {
  const row = session.row
  return {
    lastRunAt,
    ...rowFacts(row, session.native),
    harnessKind: row.harnessKind,
    id: row.id,
    running: context.running.has(row.id),
    origin: row.origin === 'external' ? 'external' : 'conciv',
    usage: row.usage,
    model: row.model,
    effort: row.effort,
    hidden: row.deletedAt !== null,
    native: readNativeRef(row),
  }
}

function rowFacts(
  row: SessionRecord,
  native: HarnessSessionMeta | undefined,
): {title: string; updatedAt: number; sizeBytes?: number} {
  if (!native) return {title: row.title ?? 'New session', updatedAt: row.updatedAt}
  return {title: row.title ?? native.derivedTitle, updatedAt: native.updatedAt, sizeBytes: native.sizeBytes}
}

function readNativeRef(row: SessionRecord): NativeSessionRef | null {
  if (!row.harnessSessionId) return null
  return {harnessKind: row.harnessKind, cwd: row.cwd, nativeId: row.harnessSessionId}
}

export async function markNew(scope: RowScope, sessionId: SessionId): Promise<void> {
  await scope.run(
    scope.db.insert(markers).values({id: MarkerId.create(scope.ids), sessionId, afterMessageId: null, kind: 'new'}),
  )
}

export async function recordSessionUsage(store: RowStore, sessionId: SessionId, usage: UsageSnapshot): Promise<void> {
  await store.run(store.db.update(sessions).set({usage, updatedAt: Date.now()}).where(eq(sessions.id, sessionId)))
}
