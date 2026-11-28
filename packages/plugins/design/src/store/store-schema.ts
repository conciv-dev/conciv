import {index, integer, primaryKey, sqliteTable, text} from 'drizzle-orm/sqlite-core'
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
    imageMismatch: text('image_mismatch', {mode: 'json'}).$type<Readonly<Record<string, number>>>(),
  },
  (table) => [index('check_log_source').on(table.source, table.session)],
)

export const components = sqliteTable(
  'components',
  {
    project: text('project').notNull(),
    tree: text('tree').notNull(),
    id: text('id').notNull(),
    names: text('names', {mode: 'json'}).$type<readonly string[]>().notNull(),
    file: text('file').notNull(),
    pkg: text('pkg'),
    version: text('version'),
    specifier: text('specifier').notNull(),
    renders: integer('renders', {mode: 'boolean'}).notNull(),
    framework: text('framework'),
    sentence: text('sentence'),
    props: text('props', {mode: 'json'}).$type<unknown>().notNull(),
    usage: text('usage'),
    story: text('story'),
    lineStart: integer('line_start').notNull(),
    lineEnd: integer('line_end').notNull(),
    imports: integer('imports').notNull(),
    previewError: text('preview_error'),
    scannedAt: integer('scanned_at').notNull(),
  },
  (table) => [primaryKey({columns: [table.project, table.tree, table.id]})],
)

export const componentSites = sqliteTable(
  'component_sites',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    project: text('project').notNull(),
    tree: text('tree').notNull(),
    componentId: text('component_id').notNull(),
    file: text('file').notNull(),
    line: integer('line').notNull(),
  },
  (table) => [index('component_sites_component').on(table.project, table.tree, table.componentId)],
)

export const componentScans = sqliteTable(
  'component_scans',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    project: text('project').notNull(),
    tree: text('tree').notNull(),
    fingerprint: text('fingerprint').notNull(),
    modules: integer('modules').notNull(),
    components: integer('components').notNull(),
    at: integer('at').notNull(),
  },
  (table) => [index('component_scans_tree').on(table.project, table.tree)],
)

export const componentFlags = sqliteTable(
  'component_flags',
  {
    project: text('project').notNull(),
    componentId: text('component_id').notNull(),
    flag: text('flag').$type<'prefer' | 'do-not-use'>().notNull(),
    at: integer('at').notNull(),
  },
  (table) => [primaryKey({columns: [table.project, table.componentId]})],
)
