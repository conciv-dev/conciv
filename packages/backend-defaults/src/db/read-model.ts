import {Effect} from 'effect'
import {causeFrom, engineErrors} from '@conciv/errors'
import {sessions} from '@conciv/backend-app-api/core/session/sql'
import {eq} from 'drizzle-orm'
import type {RowStore} from './connection.js'

export const readModel = Effect.fn('core.sessions.readModel')(function* (store: RowStore, id: string) {
  const rows = yield* store.db
    .select({model: sessions.model})
    .from(sessions)
    .where(eq(sessions.id, id))
    .pipe(Effect.mapError((cause) => engineErrors.SESSION_READ_FAILED({step: 'read the session', ...causeFrom(cause)})))
  return rows[0]?.model ?? null
})
