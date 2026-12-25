import type {EngineRuntime} from '../engine/lib/logging.js'
import type {EvlogError} from 'evlog'
import {and, asc, desc, eq, gte, isNotNull, lt, lte, max, sql} from 'drizzle-orm'
import {Effect} from 'effect'
import type {MessagePage} from '@tanstack/ai-persistence'
import type {ModelMessage} from '@conciv/types/chat-message-types'
import type {ChatStores} from './chat-server.js'
import {chatActivities, chatMessages, chatMetadata, chatRuns} from '../db/run-schema.js'
import {sessions} from '@conciv/backend-app-api/core/session/sql'
import type {RowStore} from '../db/connection.js'
import {aiErrors, causeFrom, engineErrors} from '@conciv/errors'
import {callRowsAtReplyStart} from './reply.js'
import {permissionActivity} from '@conciv/types/permission-rows'

type ActivityRecords = Parameters<ChatStores['activities']['saveActivities']>[1]

function withKeptApprovals(stored: ActivityRecords, records: ActivityRecords): ActivityRecords {
  const given = new Set(records.map((record) => record.id))
  const kept = stored.filter(
    (record) => record.activityType === permissionActivity.activityType && !given.has(record.id),
  )
  return [...records, ...kept]
}

type RunRecord = NonNullable<Awaited<ReturnType<ChatStores['runs']['get']>>>

type RunPatch = Parameters<ChatStores['runs']['update']>[1]

function mapRun(row: typeof chatRuns.$inferSelect): RunRecord {
  return {
    runId: row.runId,
    threadId: row.threadId,
    status: row.status,
    startedAt: row.startedAt,
    ...(row.finishedAt === null ? {} : {finishedAt: row.finishedAt}),
    ...(row.error === null
      ? {}
      : {error: {message: row.error, ...(row.errorCode === null ? {} : {code: row.errorCode})}}),
    ...(row.usageJson === null ? {} : {usage: row.usageJson}),
    ...(row.sandboxKey === null ? {} : {sandboxKey: row.sandboxKey}),
    ...(row.detachedSince === null ? {} : {detachedSince: row.detachedSince}),
    ...(row.cancelRequested === null ? {} : {cancelRequested: row.cancelRequested}),
    ...(row.driverEpoch === null ? {} : {driverEpoch: row.driverEpoch}),
  }
}

type RunColumns = Partial<typeof chatRuns.$inferInsert>

function outcomeColumns(patch: RunPatch): RunColumns {
  return {
    ...(patch.status === undefined ? {} : {status: patch.status}),
    ...(patch.finishedAt === undefined ? {} : {finishedAt: patch.finishedAt}),
    ...(patch.error === undefined ? {} : {error: patch.error.message, errorCode: patch.error.code ?? null}),
    ...(patch.usage === undefined ? {} : {usageJson: patch.usage}),
  }
}

function durableColumns(patch: RunPatch): RunColumns {
  return {
    ...('sandboxKey' in patch ? {sandboxKey: patch.sandboxKey ?? null} : {}),
    ...('detachedSince' in patch ? {detachedSince: patch.detachedSince ?? null} : {}),
    ...('cancelRequested' in patch ? {cancelRequested: patch.cancelRequested ?? null} : {}),
    ...('driverEpoch' in patch ? {driverEpoch: patch.driverEpoch ?? null} : {}),
  }
}

type ThreadWindow = {limit?: number; before?: string}

const metadataAt = (namespace: string, key: string) =>
  and(eq(chatMetadata.namespace, namespace), eq(chatMetadata.key, key))

type StoreOptions = {
  runtime: EngineRuntime
  readHarness: (threadId: string) => Effect.Effect<string, EvlogError>
  saved?: (threadId: string, messages: readonly ModelMessage[], at: number) => Effect.Effect<void>
}

function newestAt(createdAts: readonly {createdAt: unknown}[]): number {
  const times = createdAts.flatMap(({createdAt}) => (typeof createdAt === 'string' ? [Date.parse(createdAt)] : []))
  const known = times.filter(Number.isFinite)
  return known.length === 0 ? Date.now() : Math.max(...known)
}

export function drizzleChatStores(store: RowStore, opts: StoreOptions): ChatStores {
  const {db} = store
  const {runtime} = opts
  const runFailed = (cause: unknown) => engineErrors.RUN_LOOKUP_FAILED(causeFrom(cause))
  const writeFailed = (cause: unknown) => engineErrors.RUN_WRITE_FAILED(causeFrom(cause))
  const activeRun = Effect.fn('ChatServer.activeRun')(function* (threadId: string) {
    const failed = (cause: unknown) => engineErrors.RUN_LOOKUP_FAILED(causeFrom(cause))
    const rows = yield* db
      .select()
      .from(chatRuns)
      .where(and(eq(chatRuns.threadId, threadId), eq(chatRuns.status, 'running')))
      .orderBy(desc(chatRuns.startedAt))
      .limit(1)
      .pipe(Effect.mapError(failed))
    const row = rows[0]
    return row === undefined ? null : yield* Effect.try({try: () => mapRun(row), catch: failed})
  })
  const get = Effect.fn('ChatServer.getRun')(function* (runId: string) {
    const rows = yield* db
      .select()
      .from(chatRuns)
      .where(eq(chatRuns.runId, runId))
      .limit(1)
      .pipe(Effect.mapError(runFailed))
    const row = rows[0]
    return row === undefined ? null : mapRun(row)
  })
  const historyFailed = (cause: unknown) =>
    engineErrors.CHAT_HISTORY_FAILED({step: 'load chat history', ...causeFrom(cause)})
  const wholeThread = Effect.fn('ChatServer.wholeThread')(function* (threadId: string) {
    const rows = yield* db
      .select({messageJson: chatMessages.messageJson})
      .from(chatMessages)
      .where(eq(chatMessages.threadId, threadId))
      .orderBy(asc(chatMessages.position))
      .pipe(Effect.mapError(historyFailed))
    return rows.map((row) => row.messageJson)
  })
  const windowEnd = Effect.fn('ChatServer.windowEnd')(function* (threadId: string, before: string | undefined) {
    if (before === undefined) {
      const newest = yield* db
        .select({position: max(chatMessages.position)})
        .from(chatMessages)
        .where(eq(chatMessages.threadId, threadId))
        .pipe(Effect.mapError(historyFailed))
      return (newest[0]?.position ?? -1) + 1
    }
    const rows = yield* db
      .select({position: chatMessages.position})
      .from(chatMessages)
      .where(and(eq(chatMessages.threadId, threadId), eq(chatMessages.messageId, before)))
      .limit(1)
      .pipe(Effect.mapError(historyFailed))
    return rows[0]?.position ?? null
  })
  const turnStartAtOrBefore = Effect.fn('ChatServer.turnStartAtOrBefore')(function* (threadId: string, from: number) {
    const rows = yield* db
      .select({position: chatMessages.position, messageId: chatMessages.messageId})
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.threadId, threadId),
          eq(chatMessages.role, 'user'),
          isNotNull(chatMessages.messageId),
          lte(chatMessages.position, from),
        ),
      )
      .orderBy(desc(chatMessages.position))
      .limit(1)
      .pipe(Effect.mapError(historyFailed))
    return rows[0] ?? {position: 0, messageId: null}
  })
  const threadWindow = Effect.fn('ChatServer.threadWindow')(function* (
    threadId: string,
    limit: number,
    before?: string,
  ): Effect.fn.Return<MessagePage, EvlogError> {
    const end = yield* windowEnd(threadId, before)
    if (end === null) return {messages: [], truncated: false}
    const start = yield* turnStartAtOrBefore(threadId, Math.max(end - limit, 0))
    const rows = yield* db
      .select({messageJson: chatMessages.messageJson})
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.threadId, threadId),
          gte(chatMessages.position, start.position),
          lt(chatMessages.position, end),
        ),
      )
      .orderBy(asc(chatMessages.position))
      .pipe(Effect.mapError(historyFailed))
    const messages = rows.map((row) => row.messageJson)
    if (start.position === 0 || start.messageId === null) return {messages, truncated: false}
    return {messages, truncated: true, cursor: start.messageId}
  })
  function loadThread(threadId: string): Promise<ModelMessage[]>
  function loadThread(threadId: string, window: ThreadWindow): Promise<ModelMessage[] | MessagePage>
  function loadThread(threadId: string, window?: ThreadWindow): Promise<ModelMessage[] | MessagePage> {
    if (window?.limit === undefined) return runtime.runInCurrentUnit(wholeThread(threadId))
    return runtime.runInCurrentUnit(threadWindow(threadId, window.limit, window.before))
  }
  const loadMessage = Effect.fn('ChatServer.loadMessage')(function* (threadId: string, messageId: string) {
    const rows = yield* db
      .select({messageJson: chatMessages.messageJson})
      .from(chatMessages)
      .where(and(eq(chatMessages.threadId, threadId), eq(chatMessages.messageId, messageId)))
      .limit(1)
      .pipe(Effect.mapError(historyFailed))
    return rows[0]?.messageJson ?? null
  })
  const persistThread = Effect.fn('ChatServer.persistThread')(function* (threadId: string, messages: ModelMessage[]) {
    const changed = yield* db
      .transaction((tx) =>
        Effect.gen(function* () {
          const tombstone = yield* tx
            .select({id: sessions.id})
            .from(sessions)
            .where(and(eq(sessions.id, threadId), isNotNull(sessions.deletedAt)))
          if (tombstone.length > 0) return null
          const dropped = yield* tx
            .delete(chatMessages)
            .where(and(eq(chatMessages.threadId, threadId), gte(chatMessages.position, messages.length)))
          const written = yield* tx.all<{createdAt: unknown}>(
            sql`INSERT INTO ${chatMessages} (thread_id, position, message_id, role, message_json) SELECT ${threadId}, CAST(key AS INTEGER), json_extract(value, '$.id'), json_extract(value, '$.role'), value FROM json_each(${JSON.stringify(messages)}) WHERE true ON CONFLICT (thread_id, position) DO UPDATE SET message_id = excluded.message_id, role = excluded.role, message_json = excluded.message_json WHERE message_json IS NOT excluded.message_json RETURNING json_extract(message_json, '$.createdAt') AS createdAt`,
          )
          return Number(dropped.changes) > 0 || written.length > 0 ? written : null
        }),
      )
      .pipe(Effect.mapError((cause) => engineErrors.TRANSCRIPT_WRITE_FAILED(causeFrom(cause))))
    if (changed !== null && opts.saved) yield* opts.saved(threadId, messages, newestAt(changed))
  }, Effect.uninterruptible)

  const read = Effect.fn('Transcript.readMetadata')(function* (namespace: string, key: string) {
    const rows = yield* db
      .select({valueJson: chatMetadata.valueJson})
      .from(chatMetadata)
      .where(metadataAt(namespace, key))
      .pipe(Effect.mapError(historyFailed))
    return rows[0]?.valueJson ?? null
  })
  const write = Effect.fn('Transcript.writeMetadata')(function* (namespace: string, key: string, value: unknown) {
    const failed = (cause: unknown) => engineErrors.TRANSCRIPT_WRITE_FAILED(causeFrom(cause))
    if (value === null || value === undefined) return yield* Effect.fail(failed(value))
    yield* db
      .insert(chatMetadata)
      .values({namespace, key, valueJson: value})
      .onConflictDoUpdate({target: [chatMetadata.namespace, chatMetadata.key], set: {valueJson: value}})
      .pipe(Effect.mapError(failed))
  })
  const runsForThread = Effect.fn('ChatServer.runsForThread')(function* (threadId: string) {
    const rows = yield* db
      .select()
      .from(chatRuns)
      .where(eq(chatRuns.threadId, threadId))
      .orderBy(asc(chatRuns.startedAt))
      .pipe(Effect.mapError(historyFailed))
    return yield* Effect.try({try: () => rows.map(mapRun), catch: historyFailed})
  })
  const createOrResume = Effect.fn('ChatServer.createOrResume')(function* ({
    runId,
    threadId,
    startedAt,
    status,
    model,
  }: Parameters<ChatStores['runs']['createOrResume']>[0]) {
    const harnessId = yield* opts.readHarness(threadId)
    yield* db
      .insert(chatRuns)
      .values({
        runId,
        threadId,
        harnessId,
        model: model === undefined || model === '' ? null : model,
        status: status ?? 'running',
        startedAt,
      })
      .onConflictDoNothing({target: chatRuns.runId})
      .pipe(Effect.mapError(writeFailed))
    const stored = yield* get(runId)
    if (stored === null) return yield* Effect.fail(aiErrors.RUN_NOT_STORED({runId}))
    return stored
  })
  const update = Effect.fn('ChatServer.update')(function* (runId: string, patch: RunPatch) {
    const set = {...outcomeColumns(patch), ...durableColumns(patch)}
    if (Object.keys(set).length === 0) return
    yield* db.update(chatRuns).set(set).where(eq(chatRuns.runId, runId)).pipe(Effect.mapError(writeFailed))
  })
  const listRunning = Effect.fn('ChatServer.listRunning')(function* () {
    const rows = yield* db
      .select()
      .from(chatRuns)
      .where(eq(chatRuns.status, 'running'))
      .pipe(Effect.mapError(runFailed))
    return rows.map(mapRun)
  })
  const listReclaimable = Effect.fn('ChatServer.listReclaimable')(function* ({
    now,
    ttlMs,
  }: Parameters<ChatStores['runs']['listReclaimable']>[0]) {
    const rows = yield* db
      .select()
      .from(chatRuns)
      .where(
        and(
          eq(chatRuns.status, 'running'),
          isNotNull(chatRuns.detachedSince),
          lte(chatRuns.detachedSince, now - ttlMs),
        ),
      )
      .pipe(Effect.mapError(runFailed))
    return rows.map(mapRun)
  })
  const loadActivities = Effect.fn('ChatServer.loadActivities')(function* (threadId: string) {
    const rows = yield* db
      .select({recordJson: chatActivities.recordJson})
      .from(chatActivities)
      .where(eq(chatActivities.threadId, threadId))
      .orderBy(asc(chatActivities.position))
      .pipe(Effect.mapError(historyFailed))
    return rows.map((row) => row.recordJson)
  })
  const saveActivities = Effect.fn('ChatServer.saveActivities')(function* (threadId: string, records: ActivityRecords) {
    const thread = yield* wholeThread(threadId)
    yield* db
      .transaction((tx) =>
        Effect.gen(function* () {
          const stored = yield* tx
            .select({recordJson: chatActivities.recordJson})
            .from(chatActivities)
            .where(eq(chatActivities.threadId, threadId))
            .orderBy(asc(chatActivities.position))
          const placed = callRowsAtReplyStart(
            thread,
            withKeptApprovals(
              stored.map((row) => row.recordJson),
              records,
            ),
          )
          yield* tx.delete(chatActivities).where(eq(chatActivities.threadId, threadId))
          if (placed.length === 0) return
          yield* tx
            .insert(chatActivities)
            .values(placed.map((recordJson, position) => ({threadId, position, recordJson})))
        }),
      )
      .pipe(Effect.mapError((cause) => engineErrors.ACTIVITY_SAVE_FAILED(causeFrom(cause))))
  })

  const remove = Effect.fn('Transcript.deleteMetadata')(function* (namespace: string, key: string) {
    yield* db
      .delete(chatMetadata)
      .where(metadataAt(namespace, key))
      .pipe(Effect.mapError((cause) => engineErrors.TRANSCRIPT_WRITE_FAILED(causeFrom(cause))))
  })
  return {
    messages: {
      loadThread,
      loadMessage: (threadId, messageId) => runtime.runInCurrentUnit(loadMessage(threadId, messageId)),
      persistThread,
      wholeThread,
      saveThread: (threadId, messages) => runtime.runInCurrentUnit(persistThread(threadId, messages)),
    },
    runs: {
      get: (runId) => runtime.runInCurrentUnit(get(runId)),
      createOrResume: (input) => runtime.runInCurrentUnit(createOrResume(input)),
      update: (runId, patch) => runtime.runInCurrentUnit(update(runId, patch)),
      findActiveRun: (threadId) => runtime.runInCurrentUnit(activeRun(threadId)),
      activeRun,
      runsForThread,
      listByThread: (threadId) => runtime.runInCurrentUnit(runsForThread(threadId)),
      known: (runId) => runtime.runInCurrentUnit(Effect.map(get(runId), (record) => record !== null)),
      listRunning: () => runtime.runInCurrentUnit(listRunning()),
      listReclaimable: (input) => runtime.runInCurrentUnit(listReclaimable(input)),
    },
    activities: {
      readRows: loadActivities,
      writeRows: saveActivities,
      loadActivities: (id) => runtime.runInCurrentUnit(loadActivities(id)),
      saveActivities: (id, records) => runtime.runInCurrentUnit(saveActivities(id, records)),
    },
    metadata: {
      read,
      write,
      get: (namespace, key) => runtime.runInCurrentUnit(read(namespace, key)),
      set: (namespace, key, value) => runtime.runInCurrentUnit(write(namespace, key, value)),
      delete: (namespace, key) => runtime.runInCurrentUnit(remove(namespace, key)),
    },
  }
}
