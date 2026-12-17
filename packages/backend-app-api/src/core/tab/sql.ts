import {integer, sqliteTable, text} from 'drizzle-orm/sqlite-core'
import type {BrowserTabId} from '@conciv/types/chat-types'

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
