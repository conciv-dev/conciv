import {index, integer, sqliteTable, text} from 'drizzle-orm/sqlite-core'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'

export const TabTable = sqliteTable(
  'tabs',
  {
    id: text().$type<BrowserTabId>().primaryKey(),
    session_id: text().$type<SessionId>(),
    connection_id: text().notNull(),
    url: text().notNull(),
    title: text().notNull(),
    focused_at: integer(),
    visible: integer({mode: 'boolean'}).notNull(),
    open: integer({mode: 'boolean'}).notNull(),
    updated_at: integer().notNull(),
  },
  (table) => [index('tabs_session_open_idx').on(table.session_id, table.open)],
)
