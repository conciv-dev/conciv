import {handlerGen} from '@orpc/effect'
import type {ContractedRouter} from '@orpc/server'
import {and, desc, eq, gte, inArray, lt, lte, or} from 'drizzle-orm'
import {Effect} from 'effect'
import type {contract} from '@conciv/protocol'
import {tokenUsageToSnapshot} from '@conciv/types/usage-types'
import {chatRuns} from '../../../db/run-schema.js'
import type {ConcivDb} from '../../../db/connection.js'
import {os, type EngineRpcContext} from './mount.js'

type RunRow = typeof chatRuns.$inferSelect

function readCursor(cursor: string) {
  const split = cursor.indexOf(':')
  const startedAt = Number(cursor.slice(0, split))
  const runId = cursor.slice(split + 1)
  return or(lt(chatRuns.startedAt, startedAt), and(eq(chatRuns.startedAt, startedAt), lt(chatRuns.runId, runId)))
}

function toRun(row: RunRow) {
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

export function runsRouter(db: ConcivDb): ContractedRouter<typeof contract.runs, EngineRpcContext> {
  return {
    list: os.runs.list.handler(
      handlerGen(function* ({input}) {
        const rows = yield* db
          .select()
          .from(chatRuns)
          .where(
            and(
              input.sessionId === undefined ? undefined : eq(chatRuns.threadId, input.sessionId),
              input.status === undefined || input.status.length === 0
                ? undefined
                : inArray(chatRuns.status, input.status),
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
        }
      }),
    ),
  }
}
