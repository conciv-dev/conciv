import {Effect} from 'effect'
import {chatRuns} from './run-schema.js'
import type {ConcivDb} from './connection.js'
import {and, inArray, isNull} from 'drizzle-orm'

export const markRunningRunsDetached = Effect.fn('db.runs.markDetached')(function* (db: ConcivDb, now: number) {
  yield* db
    .update(chatRuns)
    .set({detachedSince: now})
    .where(and(inArray(chatRuns.status, ['running', 'interrupted']), isNull(chatRuns.detachedSince)))
})
