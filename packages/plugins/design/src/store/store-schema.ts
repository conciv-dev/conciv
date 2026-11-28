import {index, integer, sqliteTable, text} from 'drizzle-orm/sqlite-core'
import type {Field} from './log-machine.js'

export const checkLog = sqliteTable(
  'check_log',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    source: text('source').notNull(),
    session: text('session').notNull(),
    frames: text('frames').notNull(),
    round: integer('round').notNull(),
    at: integer('at').notNull(),
    fields: text('fields', {mode: 'json'}).$type<Readonly<Record<string, Field>>>().notNull(),
  },
  (table) => [index('check_log_source').on(table.source, table.session)],
)
