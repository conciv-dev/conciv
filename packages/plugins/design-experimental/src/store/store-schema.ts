import {sql} from 'drizzle-orm'
import {check, integer, primaryKey, real, sqliteTable, text, uniqueIndex} from 'drizzle-orm/sqlite-core'
import type {Cardinality, EdgeKind, EdgeReason, Score} from '../model/edge.js'
import type {Fingerprints, Standing} from '../model/mapping.js'
import type {KeyedOpening} from '../model/opening.js'
import type {FigmaNodesDocument} from '../figma/figma-schema.js'
import type {Ref} from '../model/ref.js'

export const targets = sqliteTable(
  'targets',
  {
    id: integer('target_id').primaryKey({autoIncrement: true}),
    project: text('project').notNull(),
    route: text('route').notNull(),
    designFile: text('design_file').notNull(),
    designNode: text('design_node').notNull(),
    fingerprints: text('fingerprints', {mode: 'json'}).$type<Fingerprints>(),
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
    state: text('state').$type<Standing['state']>().notNull(),
    runs: integer('runs').notNull(),
    missing: integer('missing').notNull(),
    cardinality: text('cardinality').$type<Cardinality>(),
    confidence: real('confidence'),
    margin: real('margin'),
    pinned: integer('pinned', {mode: 'boolean'}),
    reason: text('reason').$type<EdgeReason['by']>(),
    reasonDetail: text('reason_detail', {mode: 'json'}).$type<Readonly<Record<string, unknown>>>(),
    movedFrom: text('moved_from', {mode: 'json'}).$type<Ref>(),
    movedWhy: text('moved_why', {mode: 'json'}).$type<EdgeReason>(),
  },
  (table) => [
    uniqueIndex('edges_pair').on(
      table.target,
      table.revision,
      table.kind,
      table.leftKey,
      sql`coalesce(${table.rightKey}, '')`,
    ),
    check(
      'edges_shape',
      sql`(${table.state} = 'orphan' and ${table.rightKey} is null and ${table.cardinality} is null and ${table.confidence} is null and ${table.margin} is null and ${table.pinned} is null and ${table.reason} is null) or (${table.state} <> 'orphan' and ${table.rightKey} is not null and ${table.cardinality} is not null and ${table.confidence} is not null and ${table.margin} is not null and ${table.pinned} is not null and ${table.reason} is not null)`,
    ),
  ],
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
  (table) => [
    uniqueIndex('ballots_pair').on(table.target, table.revision, table.kind, table.leftKey, table.candidateKey),
  ],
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

export const designs = sqliteTable(
  'designs',
  {
    file: text('file').notNull(),
    node: text('node').notNull(),
    version: text('version'),
    document: text('document', {mode: 'json'}).$type<FigmaNodesDocument>().notNull(),
    at: integer('at').notNull(),
  },
  (table) => [primaryKey({columns: [table.file, table.node]})],
)
