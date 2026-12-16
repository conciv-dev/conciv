import {index, integer, primaryKey, sqliteTable, text} from 'drizzle-orm/sqlite-core'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'

export const TabTable = sqliteTable('tabs', {
  id: text().$type<BrowserTabId>().primaryKey(),
  connection_id: text().notNull(),
  url: text().notNull(),
  title: text().notNull(),
  focused_at: integer(),
  visible: integer({mode: 'boolean'}).notNull(),
  open: integer({mode: 'boolean'}).notNull(),
  updated_at: integer().notNull(),
})

export const TabSessionTable = sqliteTable(
  'tab_sessions',
  {
    tab_id: text().$type<BrowserTabId>().notNull(),
    session_id: text().$type<SessionId>().notNull(),
  },
  (table) => [
    primaryKey({columns: [table.tab_id, table.session_id]}),
    index('tab_sessions_session_idx').on(table.session_id),
  ],
)
