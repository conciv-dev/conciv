import {sessions} from '@conciv/backend-app-api/core/session/sql'
import {eq} from 'drizzle-orm'
import type {RowStore} from './connection.js'

export async function readModel(store: RowStore, id: string): Promise<string | null> {
  const rows = await store.run(store.db.select({model: sessions.model}).from(sessions).where(eq(sessions.id, id)))
  return rows[0]?.model ?? null
}
