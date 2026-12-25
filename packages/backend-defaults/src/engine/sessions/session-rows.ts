import {Effect, Result} from 'effect'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {and, desc, eq, getTableColumns, inArray, isNotNull, isNull, lt, max, or, sql} from 'drizzle-orm'
import {keyBy, mapValues, omit, uniqBy} from 'es-toolkit'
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
import {markers, sessionHarnesses} from '../../db/schema.js'
import {MarkerId} from '../../marker-id.js'
import type {UsageSnapshot} from '@conciv/types/usage-types'
import {sessions} from '@conciv/backend-app-api/core/session/sql'
import type {ConcivDb, RowStore} from '../../db/connection.js'
import {realpathOrSelf, sameCwd} from '@conciv/harness/cwd'
import {pageAfter} from '@conciv/harness/page'
import type {EngineRuntime} from '../lib/logging.js'
import {causeFrom, engineErrors, engineRuntimeErrors} from '@conciv/errors'
import type {EvlogError} from 'evlog'
import {Log} from '@internal/log'

export type RowScope = RowStore & {
  harnessKind: string
  cwd: string
  publishCreated: (born: SessionRecord) => Effect.Effect<void>
  ids: Maker
}

const openHarnessSessionId = sql<HarnessSessionId | null>`(select ${sessionHarnesses.harnessSessionId} from ${sessionHarnesses} where ${sessionHarnesses.sessionId} = ${sessions.id} and ${sessionHarnesses.endedAt} is null)`

const sessionColumns = {
  ...getTableColumns(sessions),
  permissions: sql<string | null>`${sessions.permissions}`,
  harnessSessionId: openHarnessSessionId,
}

const nativeKeyTarget = [sessionHarnesses.harnessKind, sessionHarnesses.cwd, sessionHarnesses.harnessSessionId]

const storedRow = (record: SessionRecord) => omit(record, ['harnessSessionId'])

const openHarnessRow = (record: SessionRecord, ref: NativeSessionRef) => ({
  sessionId: record.id,
  harnessKind: ref.harnessKind,
  harnessSessionId: ref.nativeId,
  cwd: ref.cwd,
  createdAt: record.createdAt,
  endedAt: null,
})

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

export const rowById = Effect.fn('core.sessions.rowById')(function* (store: RowStore, id: SessionId) {
  const failed = (cause: unknown) => engineErrors.SESSION_READ_FAILED({step: 'read the session', ...causeFrom(cause)})
  const row = yield* store.db
    .select(sessionColumns)
    .from(sessions)
    .where(eq(sessions.id, id))
    .get()
    .pipe(Effect.mapError(failed))
  if (row === undefined) return null
  return yield* Effect.try({try: () => sessionRecord(row), catch: failed})
})

export const rowByNativeRef = Effect.fn('core.sessions.rowByNativeRef')(function* (
  store: RowStore,
  ref: NativeSessionRef,
) {
  const failed = (cause: unknown) =>
    engineErrors.SESSION_READ_FAILED({step: 'read the native session', ...causeFrom(cause)})
  const rows = yield* store.db
    .select(sessionColumns)
    .from(sessions)
    .innerJoin(sessionHarnesses, eq(sessionHarnesses.sessionId, sessions.id))
    .where(
      and(
        eq(sessionHarnesses.harnessKind, ref.harnessKind),
        eq(sessionHarnesses.cwd, ref.cwd),
        eq(sessionHarnesses.harnessSessionId, ref.nativeId),
      ),
    )
    .pipe(Effect.mapError(failed))
  const row = rows[0]
  if (!row) return null
  return yield* Effect.try({try: () => sessionRecord(row), catch: failed})
})

export type FreshRowInput = Omit<SessionRecordInput, 'createdAt' | 'updatedAt'>

function freshRecord(input: FreshRowInput): SessionRecord {
  const now = Date.now()
  return SessionRecordSchema.parse({...input, createdAt: now, updatedAt: now})
}

export const createRow = Effect.fn('core.sessions.createRow')(function* (scope: RowScope, input: FreshRowInput) {
  const failed = (cause: unknown) =>
    engineErrors.SESSION_CREATE_FAILED({step: 'create the session', ...causeFrom(cause)})
  const record = yield* Effect.try({try: () => freshRecord(input), catch: failed})
  yield* scope.db.insert(sessions).values(storedRow(record)).pipe(Effect.mapError(failed))
  yield* scope.publishCreated(record)
  return record
}, Effect.uninterruptible)

type NativeClaim = {ref: NativeSessionRef; origin: 'agent' | 'external'}

const claimNativeRow = Effect.fn('core.sessions.claimNativeRow')(function* (scope: RowScope, claim: NativeClaim) {
  const now = Date.now()
  const failed = (cause: unknown) => engineErrors.NATIVE_CLAIM_FAILED(causeFrom(cause))
  const record = yield* Effect.try({
    try: () =>
      SessionRecordSchema.parse({
        id: SessionIdMaker.create(scope.ids),
        harnessSessionId: claim.ref.nativeId,
        harnessKind: claim.ref.harnessKind,
        origin: claim.origin,
        title: null,
        model: null,
        usage: null,
        cwd: claim.ref.cwd,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      }),
    catch: failed,
  })
  const claimed = yield* Effect.result(
    scope.db.transaction((tx) =>
      Effect.gen(function* () {
        yield* tx.insert(sessions).values(storedRow(record))
        const held = yield* tx
          .insert(sessionHarnesses)
          .values(openHarnessRow(record, claim.ref))
          .onConflictDoNothing({target: nativeKeyTarget})
          .returning({sessionId: sessionHarnesses.sessionId})
        if (held.length === 0) return yield* Effect.fail(engineRuntimeErrors.NATIVE_ROW_CLAIMED())
      }),
    ),
  )
  if (Result.isFailure(claimed) && !engineRuntimeErrors.NATIVE_ROW_CLAIMED.is(claimed.failure))
    return yield* Effect.fail(failed(claimed.failure))
  if (Result.isSuccess(claimed)) yield* scope.publishCreated(record)
  else
    yield* Log.info(
      '[core] another session claimed this harness session first, answering with the session that holds it',
      {
        harnessKind: claim.ref.harnessKind,
        nativeId: claim.ref.nativeId,
      },
    )
  const settled = yield* rowByNativeRef(scope, claim.ref)
  if (settled === null)
    return yield* Effect.fail(engineRuntimeErrors.NATIVE_ROW_VANISHED({nativeId: claim.ref.nativeId}))
  return settled
}, Effect.uninterruptible)

export const nativeIdFor = (store: RowStore, id: SessionId) =>
  rowById(store, id).pipe(Effect.map((row) => row?.harnessSessionId ?? null))

type NativeRecording = {sessionId: SessionId; harnessKind: string; nativeId: HarnessSessionId}

export const recordNativeId = Effect.fn('core.sessions.recordNativeId')(function* (
  store: RowStore,
  recording: NativeRecording,
) {
  const now = Date.now()
  const openRow = and(eq(sessionHarnesses.sessionId, recording.sessionId), isNull(sessionHarnesses.endedAt))
  const landed = yield* store.db
    .transaction((tx) =>
      Effect.gen(function* () {
        const row = yield* tx
          .select({harnessKind: sessions.harnessKind, cwd: sessions.cwd})
          .from(sessions)
          .where(eq(sessions.id, recording.sessionId))
          .get()
        if (row === undefined || row.harnessKind !== recording.harnessKind) return 'notOnThisHarness' as const
        const open = yield* tx
          .select({harnessSessionId: sessionHarnesses.harnessSessionId})
          .from(sessionHarnesses)
          .where(openRow)
          .get()
        if (open?.harnessSessionId === recording.nativeId) return 'recorded' as const
        const thread = and(
          eq(sessionHarnesses.harnessKind, recording.harnessKind),
          eq(sessionHarnesses.cwd, row.cwd),
          eq(sessionHarnesses.harnessSessionId, recording.nativeId),
        )
        const held = yield* tx
          .select({sessionId: sessionHarnesses.sessionId})
          .from(sessionHarnesses)
          .where(thread)
          .get()
        if (held !== undefined && held.sessionId !== recording.sessionId) return 'heldElsewhere' as const
        if (open !== undefined) yield* tx.update(sessionHarnesses).set({endedAt: now}).where(openRow)
        if (held === undefined)
          yield* tx.insert(sessionHarnesses).values({
            sessionId: recording.sessionId,
            harnessKind: recording.harnessKind,
            harnessSessionId: recording.nativeId,
            cwd: row.cwd,
            createdAt: now,
            endedAt: null,
          })
        else yield* tx.update(sessionHarnesses).set({endedAt: null}).where(thread)
        yield* tx.update(sessions).set({updatedAt: now}).where(eq(sessions.id, recording.sessionId))
        return 'recorded' as const
      }),
    )
    .pipe(Effect.mapError((cause) => engineErrors.NATIVE_CLAIM_FAILED(causeFrom(cause))))
  if (landed === 'recorded') return
  const told = {
    sessionId: recording.sessionId,
    harnessKind: recording.harnessKind,
    nativeId: recording.nativeId,
  }
  yield* landed === 'notOnThisHarness'
    ? Log.info('[core] a harness session arrived for a session that is not on that harness, dropping it', told)
    : Log.warn('[core] a harness session another session already holds arrived, the session keeps none open', told)
}, Effect.uninterruptible)

export const ensureRow = Effect.fn('core.sessions.ensureRow')(function* (scope: RowScope, id: SessionId) {
  const failed = (cause: unknown) =>
    engineErrors.SESSION_CREATE_FAILED({step: 'ensure the session exists', ...causeFrom(cause)})
  const record = yield* Effect.try({
    try: () =>
      freshRecord({
        id,
        harnessSessionId: null,
        harnessKind: scope.harnessKind,
        origin: 'chat',
        title: null,
        model: null,
        usage: null,
        cwd: scope.cwd,
        deletedAt: null,
      }),
    catch: failed,
  })
  const born = yield* scope.db
    .insert(sessions)
    .values(storedRow(record))
    .onConflictDoNothing({target: sessions.id})
    .returning({id: sessions.id})
    .pipe(Effect.mapError(failed))
  if (born.length === 0) return
  yield* scope.publishCreated(record)
  yield* markNew(scope, id)
}, Effect.uninterruptible)

const LATEST_ROW_WINDOW = 50

const cwdSpellings = (cwd: string): string[] => [...new Set([cwd, realpathOrSelf(cwd)])]

const latestRow = Effect.fn('core.sessions.latestRow')(function* (scope: RowScope) {
  const failed = (cause: unknown) =>
    engineErrors.SESSION_READ_FAILED({step: 'read the latest session', ...causeFrom(cause)})
  const rows = yield* scope.db
    .select(sessionColumns)
    .from(sessions)
    .where(and(isNull(sessions.deletedAt), eq(sessions.origin, 'chat'), inArray(sessions.cwd, cwdSpellings(scope.cwd))))
    .orderBy(desc(sessions.updatedAt))
    .limit(LATEST_ROW_WINDOW)
    .pipe(Effect.mapError(failed))
  return yield* Effect.try({
    try: () => rows.map(sessionRecord).find((row) => sameCwd(row.cwd, scope.cwd)) ?? null,
    catch: failed,
  })
})

type ThreadClaim = {harnessKind: string; session: SessionRecord}

const claimsOnThread = Effect.fn('core.sessions.claimsOnThread')(function* (
  store: RowStore,
  thread: {cwd: string; nativeId: HarnessSessionId},
): Effect.fn.Return<ThreadClaim[], EvlogError> {
  const rows = yield* store.db
    .select({...sessionColumns, claimedUnder: sessionHarnesses.harnessKind})
    .from(sessions)
    .innerJoin(sessionHarnesses, eq(sessionHarnesses.sessionId, sessions.id))
    .where(and(eq(sessionHarnesses.cwd, thread.cwd), eq(sessionHarnesses.harnessSessionId, thread.nativeId)))
    .orderBy(sessionHarnesses.harnessKind)
    .pipe(Effect.mapError((cause) => engineErrors.SESSIONS_NOT_LISTED(causeFrom(cause))))
  return yield* Effect.try({
    try: () => rows.map((row) => ({harnessKind: row.claimedUnder, session: sessionRecord(row)})),
    catch: (cause) => engineErrors.SESSION_READ_FAILED({step: 'read the native session', ...causeFrom(cause)}),
  })
})

export type ResolveAsk = {id?: string; harnessKind?: string}

type ResolvedSession = Effect.Effect<{sessionId: SessionId}, EvlogError>

function readingStore<A>(step: string, read: () => Effect.Effect<A, unknown>): Effect.Effect<A, EvlogError> {
  return read().pipe(Effect.mapError((cause) => engineErrors.SESSION_NOT_RESOLVED({step, ...causeFrom(cause)})))
}

function openedSession(opened: {sessionId: SessionId} | null): ResolvedSession {
  return opened === null ? Effect.fail(engineErrors.NOT_FOUND()) : Effect.succeed(opened)
}

function resolveThread(scope: RowScope, ask: {nativeId: HarnessSessionId; harnessKind?: string}): ResolvedSession {
  return Effect.gen(function* () {
    const {nativeId, harnessKind} = ask
    if (harnessKind !== undefined)
      return yield* openedSession(
        yield* readingStore('opening the harness session', () =>
          openNativeRow(scope, {harnessKind, cwd: scope.cwd, nativeId}),
        ),
      )
    const claims = yield* readingStore('reading the sessions that claim the harness session', () =>
      claimsOnThread(scope, {cwd: scope.cwd, nativeId}),
    )
    const claimingKinds = [...new Set(claims.map((claim) => claim.harnessKind))]
    const claimingSessions = new Set(claims.map((claim) => claim.session.id))
    if (claimingSessions.size > 1) {
      yield* Log.info('[core] more than one session claims this harness session, refusing to guess which is meant', {
        nativeId,
        kinds: claimingKinds,
        cwd: scope.cwd,
      })
      return yield* Effect.fail(engineErrors.HARNESS_SESSION_AMBIGUOUS({nativeId, kinds: claimingKinds}))
    }
    const onlyClaim = claims[0]
    if (onlyClaim)
      return yield* openedSession(onlyClaim.session.deletedAt === null ? {sessionId: onlyClaim.session.id} : null)
    yield* Log.info('[core] no session claims this harness session, opening it under the harness the engine runs', {
      harnessKind: scope.harnessKind,
      nativeId,
      cwd: scope.cwd,
    })
    return yield* openedSession(
      yield* readingStore('opening the harness session', () =>
        openNativeRow(scope, {harnessKind: scope.harnessKind, cwd: scope.cwd, nativeId}),
      ),
    )
  })
}

export function resolveRow(scope: RowScope, body: ResolveAsk): ResolvedSession {
  return Effect.gen(function* () {
    const asked = body.id
    if (asked !== undefined && asked !== '' && isSessionId(asked)) {
      const existing = yield* readingStore('reading the session row', () => rowById(scope, asked))
      return yield* openedSession(existing?.deletedAt === null ? {sessionId: existing.id} : null)
    }
    const nativeId = HarnessSessionIdSchema.safeParse(asked)
    if (nativeId.success) return yield* resolveThread(scope, {nativeId: nativeId.data, harnessKind: body.harnessKind})
    const latest = yield* readingStore('reading the latest session row', () => latestRow(scope))
    if (latest) return {sessionId: latest.id}
    const minted = SessionIdMaker.create(scope.ids)
    yield* readingStore('making the session row', () => ensureRow(scope, minted))
    return {sessionId: minted}
  })
}

export const openNativeRow = Effect.fn('core.sessions.openNativeRow')(function* (
  scope: RowScope,
  ref: NativeSessionRef,
) {
  const existing = yield* rowByNativeRef(scope, ref)
  if (existing) return existing.deletedAt === null ? {sessionId: existing.id} : null
  const claimed = yield* claimNativeRow(scope, {ref, origin: 'external'})
  return {sessionId: claimed.id}
})

export const tombstoneRow = Effect.fn('core.sessions.tombstoneRow')(function* (store: RowStore, id: SessionId) {
  yield* store.db
    .update(sessions)
    .set({deletedAt: Date.now(), updatedAt: Date.now()})
    .where(eq(sessions.id, id))
    .pipe(Effect.mapError((cause) => engineErrors.SESSION_DELETE_FAILED(causeFrom(cause))))
})

export const restoreRow = Effect.fn('core.sessions.restoreRow')(function* (store: RowStore, id: SessionId) {
  yield* store.db
    .update(sessions)
    .set({deletedAt: null, updatedAt: Date.now()})
    .where(eq(sessions.id, id))
    .pipe(Effect.mapError((cause: unknown) => engineErrors.SESSION_RESTORE_FAILED(causeFrom(cause))))
})

export const setPermissions = Effect.fn('core.sessions.setPermissions')(function* (
  store: RowStore,
  id: SessionId,
  rules: PermissionRule[],
) {
  yield* store.db
    .update(sessions)
    .set({permissions: rules, updatedAt: Date.now()})
    .where(eq(sessions.id, id))
    .pipe(Effect.mapError((cause: unknown) => engineErrors.SESSION_PERMISSIONS_FAILED(causeFrom(cause))))
})

export const setMetadata = Effect.fn('core.sessions.setMetadata')(function* (
  store: RowStore,
  id: SessionId,
  metadata: SessionMetadata,
) {
  yield* store.db
    .update(sessions)
    .set({metadata, updatedAt: Date.now()})
    .where(eq(sessions.id, id))
    .pipe(Effect.mapError((cause: unknown) => engineErrors.SESSION_METADATA_FAILED(causeFrom(cause))))
})

export const ensureAgentRow = Effect.fn('core.sessions.ensureAgentRow')(function* (
  scope: RowScope,
  ref: NativeSessionRef,
) {
  const existing = yield* rowByNativeRef(scope, ref)
  if (existing) return existing
  return yield* claimNativeRow(scope, {ref, origin: 'agent'})
})

const mintExternalRow = Effect.fn('core.sessions.mintExternalRow')(function* (scope: RowScope) {
  const created = yield* createRow(scope, {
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
})

export const anonymousExternalRow = Effect.fn('core.sessions.anonymousExternalRow')(function* (scope: RowScope) {
  const failed = (cause: unknown) => engineErrors.CALLER_SESSION_FAILED(causeFrom(cause))
  const rows = yield* scope.db
    .select(sessionColumns)
    .from(sessions)
    .where(
      and(
        eq(sessions.origin, 'external'),
        eq(sessions.harnessKind, scope.harnessKind),
        isNull(openHarnessSessionId),
        isNull(sessions.deletedAt),
        inArray(sessions.cwd, cwdSpellings(scope.cwd)),
      ),
    )
    .orderBy(desc(sessions.createdAt))
    .limit(1)
    .pipe(Effect.mapError(failed))
  const existing = rows[0]
  if (existing) return yield* Effect.try({try: () => sessionRecord(existing).id, catch: failed})
  return yield* mintExternalRow(scope)
})

export const recordActivity = Effect.fn('core.sessions.recordActivity')(function* (
  store: RowStore,
  sessionId: SessionId,
  title: string,
  at: number,
) {
  yield* store.db
    .update(sessions)
    .set({
      updatedAt: sql`max(${sessions.updatedAt}, ${at})`,
      title: sql`coalesce(${sessions.title}, iif(${sessions.origin} = 'chat', ${title === '' ? null : title}, null))`,
    })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.deletedAt)))
    .pipe(Effect.mapError((cause) => engineErrors.SESSION_METADATA_FAILED(causeFrom(cause))))
})

type HarnessSwitch = {sessionId: SessionId; harnessKind: string; model: string | null}

export const switchRowHarness = Effect.fn('core.sessions.switchRowHarness')(function* (
  store: RowStore,
  target: HarnessSwitch,
) {
  const now = Date.now()
  yield* store.db
    .transaction((tx) =>
      Effect.gen(function* () {
        yield* tx
          .update(sessionHarnesses)
          .set({endedAt: now})
          .where(and(eq(sessionHarnesses.sessionId, target.sessionId), isNull(sessionHarnesses.endedAt)))
        yield* tx
          .update(sessions)
          .set({harnessKind: target.harnessKind, model: target.model, effort: null, updatedAt: now})
          .where(eq(sessions.id, target.sessionId))
        yield* tx
          .delete(chatMetadata)
          .where(
            and(eq(chatMetadata.namespace, TRANSCRIPT_NAMESPACE), eq(chatMetadata.key, anchorKey(target.sessionId))),
          )
      }),
    )
    .pipe(Effect.mapError((cause: unknown) => engineErrors.SESSION_SWITCH_FAILED(causeFrom(cause))))
})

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
  transcriptExists: (row: SessionRecord) => Effect.Effect<boolean>
}

type NativeSession = {harnessKind: string; meta: HarnessSessionMeta; found: Found}

type PageEntry =
  | {kind: 'native'; native: NativeSession; cursor: HarnessListCursor}
  | {kind: 'row'; row: SessionRecord; cursor: HarnessListCursor}

type ListedSession = {row: SessionRecord; native: HarnessSessionMeta | undefined}

type ListedHit = ListedSession & {found: Found; preview: NativeSessionRef | null}

export const listSessionMetas = Effect.fn('core.sessions.listSessionMetas')(function* (
  input: SessionListInput,
): Effect.fn.Return<{sessions: Omit<SessionHit, 'resume'>[]; next: HarnessListCursor | null}, EvlogError> {
  const rows = yield* concivOnlyEntries(input)
  const frontier = sourcesFrontier([...input.nativePages.map(({page}) => page.next), rows.next])
  const entries = [...nativeEntries(input.nativePages), ...rows.entries]
  const covered = frontier === null ? entries : entries.filter((entry) => !olderThan(entry.cursor, frontier))
  const merged = pageAfter(covered, input.page, (entry) => entry.cursor)
  const listed = yield* listedSessions(merged.items, input)
  const lastRuns = yield* lastRunStarts(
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
})

export const buildSessionMeta = Effect.fn('core.sessions.buildSessionMeta')(function* (
  context: MetaContext,
  session: ListedSession,
) {
  const lastRuns = yield* lastRunStarts(context.store, [session.row.id])
  return rowMeta(session, context, lastRuns[session.row.id] ?? null)
})

const lastRunStarts = Effect.fn('core.sessions.lastRunStarts')(function* (
  store: RowStore,
  sessionIds: readonly string[],
) {
  const empty: Record<string, number> = {}
  if (sessionIds.length === 0) return empty
  const newest = yield* store.db
    .select({threadId: chatRuns.threadId, startedAt: max(chatRuns.startedAt)})
    .from(chatRuns)
    .where(inArray(chatRuns.threadId, [...sessionIds]))
    .groupBy(chatRuns.threadId)
    .pipe(Effect.mapError((cause: unknown) => engineErrors.SESSION_RUN_TIMES_FAILED(causeFrom(cause))))
  const started = newest.flatMap(({threadId, startedAt}) => (startedAt === null ? [] : [{threadId, startedAt}]))
  return mapValues(
    keyBy(started, (run) => run.threadId),
    (run) => run.startedAt,
  )
})

function nativeEntries(pages: NativePage[]): PageEntry[] {
  return pages.flatMap(({harnessKind, page, found}) =>
    page.sessions.map((meta): PageEntry => ({
      kind: 'native',
      native: {harnessKind, meta, found: found?.get(meta.id) ?? NOT_FOUND},
      cursor: {updatedAt: meta.updatedAt, id: meta.id},
    })),
  )
}

const concivOnlyEntries = Effect.fn('core.sessions.concivOnlyEntries')(function* (
  input: SessionListInput,
): Effect.fn.Return<{entries: PageEntry[]; next: HarnessListCursor | null}, EvlogError> {
  const after = input.page.after
  const rows = yield* input.store.db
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
    .limit(input.page.limit + 1)
    .pipe(Effect.mapError((cause) => engineErrors.SESSIONS_NOT_LISTED(causeFrom(cause))))
  const read = rowsInCwd(rows, input.cwd, input.runtime)
  const unlisted = yield* Effect.filter(read, (row) => Effect.map(listedNatively(row, input), (listed) => !listed), {
    concurrency: 'unbounded',
  })
  const last = read.at(-1)
  return {
    entries: unlisted.map((row) => ({kind: 'row', row, cursor: {updatedAt: row.updatedAt, id: row.id}})),
    next: rows.length > input.page.limit && last !== undefined ? {updatedAt: last.updatedAt, id: last.id} : null,
  }
})

const listedNatively = Effect.fn('core.sessions.listedNatively')(function* (
  row: SessionRecord,
  input: SessionListInput,
): Effect.fn.Return<boolean> {
  const nativeId = row.harnessSessionId
  const page = input.nativePages.find(({harnessKind}) => harnessKind === row.harnessKind)?.page
  if (nativeId === null || page === undefined) return false
  return page.sessions.some((meta) => meta.id === nativeId) || (yield* input.transcriptExists(row))
})

function likePattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, (character) => `\\${character}`)}%`
}

const listedSessions = Effect.fn('core.sessions.listedSessions')(function* (
  entries: PageEntry[],
  input: SessionListInput,
): Effect.fn.Return<ListedHit[], EvlogError> {
  const natives = entries.filter((entry) => entry.kind === 'native').map((entry) => entry.native)
  const current = yield* currentOwners(input, natives)
  const earlier = yield* earlierOwners(
    input,
    natives.filter((native) => !current.has(buildNativeKey(native))),
  )
  const listed = yield* Effect.forEach(
    entries,
    (entry) =>
      entry.kind === 'row'
        ? Effect.succeed({row: entry.row, native: undefined, found: NOT_FOUND, preview: readNativeRef(entry.row)})
        : listedNative(
            entry.native,
            input,
            current.get(buildNativeKey(entry.native)),
            earlier.get(buildNativeKey(entry.native)),
          ),
    {concurrency: 'unbounded'},
  )
  return uniqBy(
    listed.filter((session) => session !== null),
    (session) => session.row.id,
  )
})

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

const currentOwners = Effect.fn('core.sessions.currentOwners')(function* (
  input: SessionListInput,
  natives: NativeSession[],
): Effect.fn.Return<Map<string, SessionRecord>, EvlogError> {
  if (natives.length === 0) return new Map()
  const homes = resolveHomes(natives, input)
  const rows = yield* input.store.db
    .select(sessionColumns)
    .from(sessions)
    .innerJoin(sessionHarnesses, eq(sessionHarnesses.sessionId, sessions.id))
    .where(
      and(
        isNull(sessionHarnesses.endedAt),
        inArray(
          sessionHarnesses.harnessSessionId,
          natives.map(({meta}) => meta.id),
        ),
      ),
    )
    .pipe(Effect.mapError((cause) => engineErrors.SESSIONS_NOT_LISTED(causeFrom(cause))))
  return new Map(
    validRows(SessionRecordSchema, rows.map(withReadablePermissions), 'a session row', input.runtime)
      .filter((row): row is SessionRecord & {harnessSessionId: HarnessSessionId} => row.harnessSessionId !== null)
      .map((row) => [nativeKey(row.harnessKind, row.harnessSessionId), row] as const)
      .filter(([key, row]) => sameCwd(row.cwd, homes[key] ?? input.cwd)),
  )
})

const earlierOwners = Effect.fn('core.sessions.earlierOwners')(function* (
  input: SessionListInput,
  natives: NativeSession[],
): Effect.fn.Return<Map<string, SessionRecord>, EvlogError> {
  if (natives.length === 0) return new Map()
  const wanted = new Set(natives.map(buildNativeKey))
  const found = yield* input.store.db
    .select({
      ownerId: sessionHarnesses.sessionId,
      harnessKind: sessionHarnesses.harnessKind,
      nativeId: sessionHarnesses.harnessSessionId,
    })
    .from(sessionHarnesses)
    .where(
      and(
        isNotNull(sessionHarnesses.endedAt),
        inArray(
          sessionHarnesses.harnessSessionId,
          natives.map(({meta}) => meta.id),
        ),
      ),
    )
    .pipe(Effect.mapError((cause) => engineErrors.SESSIONS_NOT_LISTED(causeFrom(cause))))
  const claims = found.filter((claim) => wanted.has(nativeKey(claim.harnessKind, claim.nativeId)))
  if (claims.length === 0) return new Map()
  const ownerRows = yield* input.store.db
    .select(sessionColumns)
    .from(sessions)
    .where(
      inArray(
        sessions.id,
        claims.map(({ownerId}) => ownerId),
      ),
    )
    .pipe(Effect.mapError((cause) => engineErrors.SESSIONS_NOT_LISTED(causeFrom(cause))))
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
})

const listedNative = Effect.fn('core.sessions.listedNative')(function* (
  native: NativeSession,
  input: SessionListInput,
  owner: SessionRecord | undefined,
  earlierOwner: SessionRecord | undefined,
): Effect.fn.Return<ListedHit | null, EvlogError> {
  const preview = {harnessKind: native.harnessKind, cwd: resolveHome(native, input), nativeId: native.meta.id}
  if (owner) return isListed(owner, input) ? {row: owner, native: native.meta, found: native.found, preview} : null
  if (earlierOwner) {
    if (!isListed(earlierOwner, input) || input.search === null) return null
    return {row: earlierOwner, native: undefined, found: native.found, preview}
  }
  const row = yield* materializedRow(native, input)
  return row === null ? null : {row, native: native.meta, found: native.found, preview}
})

function isListed(row: SessionRecord, input: SessionListInput): boolean {
  return row.deletedAt === null || input.includeHidden
}

const materializedRow = Effect.fn('core.sessions.materializedRow')(function* (
  native: NativeSession,
  input: SessionListInput,
): Effect.fn.Return<SessionRecord | null, EvlogError> {
  const cwd = resolveHome(native, input)
  const scope: RowScope = {
    ...input.store,
    harnessKind: native.harnessKind,
    cwd,
    publishCreated: input.publishCreated,
    ids: input.ids,
  }
  const opened = yield* openNativeRow(scope, {
    harnessKind: native.harnessKind,
    cwd,
    nativeId: native.meta.id,
  })
  if (opened === null) return null
  const row = yield* rowById(input.store, opened.sessionId)
  if (row === null) return yield* Effect.fail(engineRuntimeErrors.LISTED_ROW_VANISHED({sessionId: opened.sessionId}))
  return row
})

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
        runtime.logInUnit(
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

export const markNew = Effect.fn('core.sessions.markNew')(function* (scope: RowScope, sessionId: SessionId) {
  yield* scope.db
    .insert(markers)
    .values({id: MarkerId.create(scope.ids), sessionId, afterMessageId: null, kind: 'new'})
    .pipe(Effect.mapError((cause: unknown) => engineErrors.SESSION_MARK_FAILED(causeFrom(cause))))
})

export const recordSessionUsage = Effect.fn('core.sessions.recordUsage')(function* (
  store: RowStore,
  sessionId: SessionId,
  usage: UsageSnapshot,
) {
  yield* store.db
    .update(sessions)
    .set({usage, updatedAt: Date.now()})
    .where(eq(sessions.id, sessionId))
    .pipe(Effect.mapError((cause) => engineErrors.SESSION_USAGE_FAILED(causeFrom(cause))))
})
