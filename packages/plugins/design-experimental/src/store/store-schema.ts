import {index, integer, real, sqliteTable, text, uniqueIndex} from 'drizzle-orm/sqlite-core'
import type {Cardinality, EdgeKind, EdgeReason, Moved, Score} from '../model/edge.js'
import type {Standing} from '../model/mapping.js'
import type {KeyedOpening} from '../model/opening.js'
import type {Model} from '../model/ref.js'

export const targets = sqliteTable(
  'targets',
  {
    id: integer('id').primaryKey({autoIncrement: true}),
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
    target: integer('target')
      .notNull()
      .references(() => targets.id),
    revision: integer('revision').notNull(),
    at: integer('at').notNull(),
    nodeModel: text('node_model').$type<Model>().notNull(),
    nodeKey: text('node_key').notNull(),
    state: text('state').$type<Standing['state']>(),
    runs: integer('runs').notNull(),
    missing: integer('missing').notNull(),
    listed: integer('listed', {mode: 'boolean'}).notNull(),
    kind: text('kind').$type<EdgeKind>(),
    rightModel: text('right_model').$type<Model>(),
    rightKey: text('right_key'),
    cardinality: text('cardinality').$type<Cardinality>(),
    confidence: real('confidence'),
    margin: real('margin'),
    pinned: integer('pinned', {mode: 'boolean'}),
    reason: text('reason', {mode: 'json'}).$type<EdgeReason>(),
    moved: text('moved', {mode: 'json'}).$type<Moved>(),
  },
  (table) => [index('edges_revision').on(table.target, table.revision)],
)

export const ballots = sqliteTable(
  'ballots',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    target: integer('target')
      .notNull()
      .references(() => targets.id),
    revision: integer('revision').notNull(),
    at: integer('at').notNull(),
    nodeModel: text('node_model').$type<Model>().notNull(),
    nodeKey: text('node_key').notNull(),
    candidateModel: text('candidate_model').$type<Model>().notNull(),
    candidateKey: text('candidate_key').notNull(),
    total: real('total').notNull(),
    terms: text('terms', {mode: 'json'}).$type<Score['terms']>().notNull(),
    won: integer('won', {mode: 'boolean'}).notNull(),
  },
  (table) => [index('ballots_revision').on(table.target, table.revision, table.nodeKey)],
)

export const openings = sqliteTable('openings', {
  file: text('file').primaryKey(),
  keys: text('keys', {mode: 'json'}).$type<Readonly<Record<number, KeyedOpening>>>().notNull(),
  at: integer('at').notNull(),
})
