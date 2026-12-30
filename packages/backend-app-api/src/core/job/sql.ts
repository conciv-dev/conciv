import type * as Job from '../job.js'
import {Timestamps} from '../database/timestamps.js'
import {index, sqliteTable, text} from 'drizzle-orm/sqlite-core'
import type {SessionId} from '@conciv/protocol/schema/session-id'
import type * as SessionMessage from '@conciv/protocol/schema/session-message'

export const JobTable = sqliteTable(
  'job',
  {
    notification_id: text().$type<SessionMessage.Id>().primaryKey(),
    id: text().notNull(),
    session_id: text().$type<SessionId>().notNull(),
    child_session_id: text().$type<SessionId>(),
    kind: text().notNull(),
    title: text(),
    status: text().$type<Job.Status>().notNull(),
    output: text(),
    error: text(),
    recovery: text({mode: 'json'}).$type<Job.Recovery>().notNull(),
    ...Timestamps,
  },
  (table) => [
    index('job_session_idx').on(table.session_id),
    index('job_child_session_idx').on(table.child_session_id),
    index('job_id_idx').on(table.id),
  ],
)
