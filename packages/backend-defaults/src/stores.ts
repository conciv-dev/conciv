import {causeFrom, engineErrors} from '@conciv/errors'
import type {EvlogError} from 'evlog'
import {and, desc, eq, gte, inArray, lt, lte, or, sql} from 'drizzle-orm'
import {Effect} from 'effect'
import type {RunsListInput, RunsListOutput} from '@conciv/protocol'
import {tokenUsageToSnapshot} from '@conciv/types/usage-types'
import {chatActivities, chatMessages, chatMetadata, chatRuns} from './db/run-schema.js'
import type {ConcivDb, RowStore} from './db/connection.js'

type RunRow = typeof chatRuns.$inferSelect

type RunsListQuery = RunsListInput & {readonly limit: number}

function readCursor(cursor: string) {
  const split = cursor.indexOf(':')
  const startedAt = Number(cursor.slice(0, split))
  const runId = cursor.slice(split + 1)
  return or(lt(chatRuns.startedAt, startedAt), and(eq(chatRuns.startedAt, startedAt), lt(chatRuns.runId, runId)))
}

function toRun(row: RunRow): RunsListOutput['runs'][number] {
  return {
    runId: row.runId,
    sessionId: row.threadId,
    harnessId: row.harnessId,
    model: row.model,
    status: row.status,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    durationMs: row.finishedAt === null ? null : row.finishedAt - row.startedAt,
    error: row.error,
    errorCode: row.errorCode,
    usage: row.usageJson === null ? null : tokenUsageToSnapshot(row.usageJson, row.model ?? undefined),
  }
}

export const listRuns = Effect.fn('core.runs.list')(function* (db: ConcivDb, input: RunsListQuery) {
  const rows = yield* db
    .select()
    .from(chatRuns)
    .where(
      and(
        input.sessionId === undefined ? undefined : eq(chatRuns.threadId, input.sessionId),
        input.status === undefined || input.status.length === 0 ? undefined : inArray(chatRuns.status, input.status),
        input.since === undefined ? undefined : gte(chatRuns.startedAt, input.since),
        input.until === undefined ? undefined : lte(chatRuns.startedAt, input.until),
        input.cursor === undefined ? undefined : readCursor(input.cursor),
      ),
    )
    .orderBy(desc(chatRuns.startedAt), desc(chatRuns.runId))
    .limit(input.limit + 1)
    .pipe(Effect.orDie)
  const page = rows.slice(0, input.limit)
  const last = page.at(-1)
  return {
    runs: page.map(toRun),
    next: rows.length > input.limit && last !== undefined ? `${last.startedAt}:${last.runId}` : null,
  } satisfies RunsListOutput
})

export const runningThreadIds = Effect.fn('core.sessions.runningThreadIds')(function* (
  store: RowStore,
): Effect.fn.Return<ReadonlySet<string>, EvlogError> {
  const rows = yield* store.db
    .selectDistinct({threadId: chatRuns.threadId})
    .from(chatRuns)
    .where(inArray(chatRuns.status, ['running', 'interrupted']))
    .pipe(Effect.mapError((cause) => engineErrors.SESSIONS_NOT_LISTED(causeFrom(cause))))
  return new Set(rows.map((row) => row.threadId))
})

export const clearThread = Effect.fn('ChatServer.clearThread')(function* (store: RowStore, threadId: string) {
  const owned = `${threadId}:`
  yield* store.db
    .transaction((tx) =>
      Effect.gen(function* () {
        yield* tx.delete(chatRuns).where(eq(chatRuns.threadId, threadId))
        yield* tx.delete(chatMessages).where(eq(chatMessages.threadId, threadId))
        yield* tx.delete(chatActivities).where(eq(chatActivities.threadId, threadId))
        yield* tx.delete(chatMetadata).where(sql`substr(${chatMetadata.key}, 1, ${owned.length}) = ${owned}`)
      }),
    )
    .pipe(Effect.mapError((cause) => engineErrors.SESSION_DELETE_FAILED(causeFrom(cause))))
})
