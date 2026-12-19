import {index, integer, primaryKey, real, sqliteTable, text, uniqueIndex} from 'drizzle-orm/sqlite-core'
import type {Cardinality, EdgeKind, EdgeReason, Score} from '../model/edge.js'
import type {Standing} from '../model/mapping.js'
import type {KeyedOpening} from '../model/opening.js'

export const targets = sqliteTable(
  'targets',
  {
    id: integer('target_id').primaryKey({autoIncrement: true}),
    project: text('project').notNull(),
    route: text('route').notNull(),
    designFile: text('design_file').notNull(),
    designNode: text('design_node').notNull(),
  },
  (table) => [uniqueIndex('targets_ref').on(table.project, table.route, table.designFile, table.designNode)],
)

export const edges = sqliteTable(
  'edges',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    target: integer('target_id')
      .notNull()
      .references(() => targets.id),
    revision: integer('revision').notNull(),
    at: integer('at').notNull(),
    kind: text('kind').$type<EdgeKind>().notNull(),
    leftKey: text('left_key').notNull(),
    rightKey: text('right_key'),
    state: text('state').$type<Standing['state']>(),
    runs: integer('runs').notNull(),
    missing: integer('missing').notNull(),
    listed: integer('listed', {mode: 'boolean'}).notNull(),
    cardinality: text('cardinality').$type<Cardinality>(),
    confidence: real('confidence'),
    margin: real('margin'),
    pinned: integer('pinned', {mode: 'boolean'}),
    reason: text('reason').$type<EdgeReason['by']>(),
    reasonDetail: text('reason_detail', {mode: 'json'}).$type<Readonly<Record<string, unknown>>>(),
    movedFrom: text('moved_from'),
    movedWhy: text('moved_why').$type<EdgeReason['by']>(),
  },
  (table) => [index('edges_pair').on(table.target, table.revision, table.kind, table.leftKey, table.rightKey)],
)

export const ballots = sqliteTable(
  'ballots',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    target: integer('target_id')
      .notNull()
      .references(() => targets.id),
    revision: integer('revision').notNull(),
    at: integer('at').notNull(),
    kind: text('kind').$type<EdgeKind>().notNull(),
    leftKey: text('left_key').notNull(),
    candidateKey: text('candidate_key').notNull(),
    score: real('score').notNull(),
    terms: text('terms', {mode: 'json'}).$type<Score['terms']>().notNull(),
    won: integer('won', {mode: 'boolean'}).notNull(),
  },
  (table) => [index('ballots_pair').on(table.target, table.revision, table.kind, table.leftKey, table.candidateKey)],
)

export const openings = sqliteTable(
  'openings',
  {
    project: text('project').notNull(),
    file: text('file').notNull(),
    keys: text('keys', {mode: 'json'}).$type<Readonly<Record<number, KeyedOpening>>>().notNull(),
    tree: text('tree'),
    at: integer('at').notNull(),
  },
  (table) => [primaryKey({columns: [table.project, table.file]})],
)
