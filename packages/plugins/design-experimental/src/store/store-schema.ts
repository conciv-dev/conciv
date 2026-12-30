import {sql} from 'drizzle-orm'
import type {Unserved} from '../model/tree.js'
import type {Model, Ref} from '../model/ref.js'
import type {ImageFormat} from '../model/image.js'
import type {AssetProducer} from '../model/shot.js'
import type {KeyedOpening} from '../model/opening.js'
import type {IntervalEdge} from '../page/intervals.js'
import type {CheckoutState} from '../model/checkout.js'
import type {StatedInterval} from '../page/measurement.js'
import type {FigmaNodesDocument} from '../figma/figma-schema.js'
import type {AssetRole, FindingFacts, UnexplainedFacts} from '../model/row.js'
import type {EdgeKind, EdgeReason, EdgeRelation, Score} from '../model/edge.js'
import type {BandTest, Culled, RefusedWhy, Standing} from '../model/mapping.js'
import {check, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex} from 'drizzle-orm/sqlite-core'

export const checkouts = sqliteTable(
  'checkouts',
  {
    id: text('checkout_id').primaryKey(),
    path: text('path').notNull(),
    repo: text('repo'),
    parent: text('parent'),
    created: integer('created').notNull(),
    lastSeen: integer('last_seen').notNull(),
    state: text('state').$type<CheckoutState>().notNull(),
  },
  (table) => [uniqueIndex('checkouts_path').on(table.path), index('checkouts_state').on(table.state, table.lastSeen)],
)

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

export const objects = sqliteTable(
  'objects',
  {
    id: text('object_id').primaryKey(),
    model: text('model').$type<Model>().notNull(),
    key: text('key').notNull(),
    firstSeen: integer('first_seen').notNull(),
    lastSeen: integer('last_seen').notNull(),
  },
  (table) => [index('objects_model').on(table.model, table.key)],
)

export const observations = sqliteTable(
  'observations',
  {
    object: text('object_id')
      .notNull()
      .references(() => objects.id),
    revision: integer('revision')
      .notNull()
      .references(() => runs.id),
    width: integer('width').notNull(),
    widthFrom: integer('width_from').notNull(),
    widthTo: integer('width_to').notNull(),
    widthFromEdge: text('width_from_edge').$type<IntervalEdge>().notNull().default('range'),
    widthToEdge: text('width_to_edge').$type<IntervalEdge>().notNull().default('range'),
    parentKey: text('parent_key'),
    name: text('name'),
    boxX: real('box_x'),
    boxY: real('box_y'),
    boxW: real('box_w'),
    boxH: real('box_h'),
    text: text('text'),
    fingerprint: text('fingerprint'),
    appearance: text('appearance'),
    unitKey: text('unit_key'),
    at: integer('at').notNull(),
  },
  (table) => [
    primaryKey({columns: [table.object, table.revision]}),
    index('observations_width').on(table.object, table.widthFrom, table.widthTo, table.revision),
    index('observations_revision').on(table.revision),
  ],
)

const UNSTATED_SLOT = 'unstated'

const NO_FLOOR = 0

export const settings = sqliteTable(
  'settings',
  {
    id: text('settings_id').primaryKey(),
    nearness: text('strategy_nearness').notNull(),
    assignment: text('strategy_assignment').notNull(),
    textStrategy: text('strategy_text').notNull(),
    structure: text('strategy_structure').notNull(),
    naming: text('strategy_naming').notNull().default(UNSTATED_SLOT),
    channelOrder: text('channel_order').notNull(),
    alignmentPx: real('alignment_px').notNull(),
    placementPercentOfSeparation: text('placement_percent_of_separation').notNull(),
    lengthPx: real('length_px').notNull(),
    angleDegrees: real('angle_degrees').notNull(),
    areaOverlapPercent: text('area_overlap_percent').notNull(),
    flatAreaDeltaE2000: real('flat_area_delta_e2000').notNull(),
    provisionalTextAndEdgeDeltaE2000: real('provisional_text_and_edge_delta_e2000').notNull(),
    boundNotationDeltaE2000: real('bound_notation_delta_e2000').notNull().default(NO_FLOOR),
    groupingWinsByRatio: text('grouping_wins_by_ratio').notNull(),
    outrankedBy: text('outranked_by').notNull(),
    pairingNearestRatio: real('pairing_nearest_ratio').notNull(),
    missingCost: real('missing_cost').notNull(),
    extraCost: real('extra_cost').notNull(),
    wrapperOpenCost: real('wrapper_open_cost').notNull(),
    wrapperExtendCost: real('wrapper_extend_cost').notNull(),
    reportWhenExpectedByChanceBelow: real('report_when_expected_by_chance_below').notNull(),
    bandIncumbent: real('band_incumbent').notNull(),
    bandMargin: real('band_margin').notNull(),
    bandConfidence: real('band_confidence').notNull().default(NO_FLOOR),
    bandScored: real('band_scored').notNull().default(NO_FLOOR),
    bandMint: integer('band_mint').notNull(),
    bandRetire: integer('band_retire').notNull(),
  },
  (table) => [
    uniqueIndex('settings_content').on(
      table.nearness,
      table.assignment,
      table.textStrategy,
      table.structure,
      table.naming,
      table.channelOrder,
      table.alignmentPx,
      table.placementPercentOfSeparation,
      table.lengthPx,
      table.angleDegrees,
      table.areaOverlapPercent,
      table.flatAreaDeltaE2000,
      table.provisionalTextAndEdgeDeltaE2000,
      table.boundNotationDeltaE2000,
      table.groupingWinsByRatio,
      table.outrankedBy,
      table.pairingNearestRatio,
      table.missingCost,
      table.extraCost,
      table.wrapperOpenCost,
      table.wrapperExtendCost,
      table.reportWhenExpectedByChanceBelow,
      table.bandIncumbent,
      table.bandMargin,
      table.bandConfidence,
      table.bandScored,
      table.bandMint,
      table.bandRetire,
    ),
  ],
)

export const runs = sqliteTable(
  'runs',
  {
    id: integer('run_id').primaryKey({autoIncrement: true}),
    target: integer('target_id')
      .notNull()
      .references(() => targets.id),
    settings: text('settings_id')
      .notNull()
      .references(() => settings.id),
    observation: text('observation').notNull(),
    designHash: text('design_hash').notNull(),
    pageHash: text('page_hash').notNull(),
    pairsMatched: integer('pairs_matched').notNull().default(0),
    pairsTentative: integer('pairs_tentative').notNull().default(0),
    pairsLost: integer('pairs_lost').notNull().default(0),
    pairsOrphaned: integer('pairs_orphaned').notNull().default(0),
    deltasReported: integer('deltas_reported'),
    deltasHonoured: integer('deltas_honoured'),
    deltasViolated: integer('deltas_violated'),
    deltasAdvisory: integer('deltas_advisory'),
    scoredUnpaired: integer('scored_unpaired'),
    designMs: integer('design_ms').notNull(),
    measureMs: integer('measure_ms').notNull(),
    pairMs: integer('pair_ms').notNull(),
    totalMs: integer('total_ms').notNull(),
    traceId: text('trace_id'),
    widthProbes: integer('width_probes'),
    checkout: text('checkout'),
    branch: text('branch'),
    head: text('head'),
    dirty: integer('dirty', {mode: 'boolean'}),
    treeUnread: text('tree_unread'),
    codeVersion: text('code_version'),
    codeCommit: text('code_commit'),
    codeDirty: integer('code_dirty', {mode: 'boolean'}),
    codeUnread: text('code_unread'),
    ballotsReclaimed: integer('ballots_reclaimed'),
    observationsReclaimed: integer('observations_reclaimed'),
    at: integer('at').notNull(),
  },
  (table) => [index('runs_target').on(table.target), index('runs_checkout').on(table.checkout, table.at)],
)

export const edges = sqliteTable(
  'edges',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    target: integer('target_id')
      .notNull()
      .references(() => targets.id),
    revision: integer('revision')
      .notNull()
      .references(() => runs.id),
    at: integer('at').notNull(),
    kind: text('kind').$type<EdgeKind>().notNull(),
    leftObject: text('left_object')
      .notNull()
      .references(() => objects.id),
    rightObject: text('right_object').references(() => objects.id),
    state: text('state').$type<Standing['state']>().notNull(),
    runs: integer('runs').notNull(),
    missing: integer('missing').notNull(),
    relation: text('relation').$type<EdgeRelation>(),
    confidence: real('confidence'),
    margin: real('margin'),
    reason: text('reason').$type<EdgeReason['by']>(),
    reasonDetail: text('reason_detail', {mode: 'json'}).$type<Readonly<Record<string, unknown>>>(),
    movedFrom: text('moved_from', {mode: 'json'}).$type<Ref>(),
    movedWhy: text('moved_why', {mode: 'json'}).$type<EdgeReason>(),
    coverId: text('cover_id'),
    coverLevel: integer('cover_level'),
    refusedTests: text('refused_tests', {mode: 'json'}).$type<readonly BandTest[]>(),
    refusedConfidence: real('refused_confidence'),
    refusedMargin: real('refused_margin'),
    refusedWhy: text('refused_why').$type<RefusedWhy>(),
  },
  (table) => [
    uniqueIndex('edges_pair').on(
      table.target,
      table.revision,
      table.kind,
      table.leftObject,
      sql`coalesce(${table.rightObject}, '')`,
    ),
    check('edges_cover', sql`(${table.coverId} is null) = (${table.coverLevel} is null)`),
    check(
      'edges_shape',
      sql`(${table.state} = 'orphan' and ${table.rightObject} is null and ${table.relation} is null and ${table.confidence} is null and ${table.margin} is null and ${table.reason} is null) or (${table.state} <> 'orphan' and ${table.rightObject} is not null and ${table.relation} is not null and ${table.confidence} is not null and ${table.margin} is not null and ${table.reason} is not null)`,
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
    revision: integer('revision')
      .notNull()
      .references(() => runs.id),
    at: integer('at').notNull(),
    kind: text('kind').$type<EdgeKind>().notNull(),
    leftKey: text('left_key').notNull(),
    candidateKey: text('candidate_key').notNull(),
    score: real('score').notNull(),
    terms: text('terms', {mode: 'json'}).$type<Score['terms']>().notNull(),
    chosen: integer('chosen', {mode: 'boolean'}).notNull(),
  },
  (table) => [
    uniqueIndex('ballots_pair').on(table.target, table.revision, table.kind, table.leftKey, table.candidateKey),
  ],
)

export const culled = sqliteTable(
  'culled',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    target: integer('target_id')
      .notNull()
      .references(() => targets.id),
    revision: integer('revision')
      .notNull()
      .references(() => runs.id),
    at: integer('at').notNull(),
    kind: text('kind').$type<EdgeKind>().notNull(),
    leftKey: text('left_key').notNull(),
    candidateKey: text('candidate_key').notNull(),
    promise: real('promise').notNull(),
    terms: text('terms', {mode: 'json'}).$type<Culled['terms']>().notNull(),
    rank: integer('rank').notNull(),
    cutoff: real('cutoff').notNull(),
    kept: integer('kept').notNull(),
    considered: integer('considered').notNull(),
    dropped: integer('dropped').notNull(),
  },
  (table) => [
    uniqueIndex('culled_pair').on(table.target, table.revision, table.kind, table.leftKey, table.candidateKey),
    index('culled_revision').on(table.revision),
  ],
)

export const openings = sqliteTable(
  'openings',
  {
    project: text('project').notNull(),
    file: text('file').notNull(),
    keys: text('keys', {mode: 'json'}).$type<Readonly<Record<number, KeyedOpening>>>().notNull(),
    at: integer('at').notNull(),
  },
  (table) => [primaryKey({columns: [table.project, table.file]})],
)

export const images = sqliteTable('images', {
  digest: text('digest').primaryKey(),
  bytes: integer('bytes').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  format: text('format').$type<ImageFormat>().notNull().default('png'),
  reclaimed: integer('reclaimed'),
  at: integer('at').notNull(),
})

export const designs = sqliteTable(
  'designs',
  {
    file: text('file').notNull(),
    node: text('node').notNull(),
    version: text('version'),
    render: text('render'),
    designSource: text('designSource'),
    readerFormat: integer('reader_format'),
    document: text('document', {mode: 'json'}).$type<FigmaNodesDocument>(),
    reclaimed: integer('reclaimed'),
    at: integer('at').notNull(),
  },
  (table) => [
    primaryKey({columns: [table.file, table.node, table.version]}),
    uniqueIndex('designs_version').on(table.file, table.node, sql`coalesce(${table.version}, '')`),
    index('designs_render').on(table.file, table.render),
    index('designs_at').on(table.at),
    check('designs_reclaimed', sql`(${table.document} is null) = (${table.reclaimed} is not null)`),
  ],
)

export const assets = sqliteTable(
  'assets',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    digest: text('digest')
      .notNull()
      .references(() => images.digest),
    role: text('role').$type<AssetRole>().notNull(),
    producer: text('producer', {mode: 'json'}).$type<AssetProducer>(),
    run: integer('run').references(() => runs.id),
    region: text('region'),
    file: text('file'),
    node: text('node'),
    render: text('render'),
    scale: real('scale'),
    picturedNode: text('pictured_node'),
    reclaimed: integer('reclaimed'),
    at: integer('at').notNull(),
  },
  (table) => [
    uniqueIndex('assets_of_region')
      .on(table.run, table.region, table.role)
      .where(sql`${table.picturedNode} is null`),
    uniqueIndex('assets_of_node')
      .on(table.run, table.region, table.role, table.picturedNode)
      .where(sql`${table.picturedNode} is not null`),
    uniqueIndex('assets_exported').on(table.file, table.node, table.render, table.scale, table.role),
    index('assets_digest').on(table.digest),
    check('assets_of_a_run', sql`(${table.run} is null) = (${table.region} is null)`),
    check(
      'assets_of_an_export',
      sql`(${table.file} is null) = (${table.node} is null) and (${table.file} is null) = (${table.render} is null) and (${table.file} is null) = (${table.scale} is null)`,
    ),
    check('assets_named', sql`${table.run} is not null or ${table.file} is not null`),
  ],
)

const WHOLE_SOURCE_PLACE = sql`("source_file" is null) = ("source_line" is null) and ("source_file" is null) = ("source_column" is null) and ("placed" = 'source') = ("source_file" is not null)`

const WHOLE_CROPS = sql`("pictured" = 'crops' and "page_digest" is not null and "design_digest" is not null and "difference_digest" is not null) or ("pictured" = 'sides' and "page_digest" is not null and "design_digest" is not null and "difference_digest" is null) or ("pictured" = 'unread' and "page_digest" is null and "design_digest" is null and "difference_digest" is null)`

export const findings = sqliteTable(
  'findings',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    target: integer('target_id')
      .notNull()
      .references(() => targets.id),
    revision: integer('revision')
      .notNull()
      .references(() => runs.id),
    at: integer('at').notNull(),
    region: text('region').notNull(),
    statement: text('statement').notNull(),
    cause: text('cause').notNull(),
    kind: text('kind').$type<FindingFacts['kind']>().notNull(),
    states: text('states', {mode: 'json'}).$type<FindingFacts['states']>().notNull(),
    hint: text('hint', {mode: 'json'}).$type<FindingFacts['hint']>().notNull(),
    statedKey: text('stated_key').notNull(),
    designKey: text('design_key').notNull(),
    pageKey: text('page_key'),
    widthFrom: integer('width_from').notNull(),
    widthTo: integer('width_to').notNull(),
    widthFromEdge: text('width_from_edge').$type<FindingFacts['widthFromEdge']>().notNull(),
    widthToEdge: text('width_to_edge').$type<FindingFacts['widthToEdge']>().notNull(),
    widths: text('widths', {mode: 'json'}).$type<readonly number[]>().notNull(),
    answered: text('answered').$type<FindingFacts['answered']>().notNull(),
    verdict: text('verdict').$type<NonNullable<FindingFacts['verdict']>>(),
    because: text('because').$type<NonNullable<FindingFacts['because']>>(),
    stands: text('stands').$type<NonNullable<FindingFacts['stands']>>(),
    observed: text('observed'),
    displaced: text('displaced', {mode: 'json'}).$type<NonNullable<FindingFacts['displaced']>>(),
    pairing: text('pairing', {mode: 'json'}).$type<FindingFacts['pairing']>().notNull(),
    pageConfidence: real('page_confidence'),
    pageMargin: real('page_margin'),
    saw: text('saw').$type<FindingFacts['saw']>().notNull(),
    placed: text('placed').$type<FindingFacts['placed']>().notNull(),
    sourceFile: text('source_file'),
    sourceLine: integer('source_line'),
    sourceColumn: integer('source_column'),
    component: text('component', {mode: 'json'}).$type<NonNullable<FindingFacts['component']>>(),
    pictured: text('pictured').$type<FindingFacts['pictured']>().notNull(),
    pageDigest: text('page_digest'),
    designDigest: text('design_digest'),
    differenceDigest: text('difference_digest'),
  },
  (table) => [
    uniqueIndex('findings_reading').on(
      table.target,
      table.revision,
      table.region,
      table.statement,
      table.widthFrom,
      table.cause,
      sql`coalesce(${table.pageKey}, '')`,
    ),
    index('findings_statement').on(table.target, table.statement, table.revision),
    index('findings_cause').on(table.target, table.cause, table.revision),
    index('findings_revision').on(table.revision),
    check(
      'findings_answer',
      sql`(${table.answered} = 'scored' and ${table.verdict} is not null and ${table.stands} is not null and ${table.because} is null) or (${table.answered} = 'absent' and ${table.verdict} is null and ${table.stands} is null and ${table.because} is not null)`,
    ),
    check('findings_pair', sql`(${table.pageConfidence} is null) = (${table.pageMargin} is null)`),
    check('findings_place', WHOLE_SOURCE_PLACE),
    check('findings_crops', WHOLE_CROPS),
  ],
)

export const unexplained = sqliteTable(
  'unexplained',
  {
    seq: integer('seq').primaryKey({autoIncrement: true}),
    target: integer('target_id')
      .notNull()
      .references(() => targets.id),
    revision: integer('revision')
      .notNull()
      .references(() => runs.id),
    at: integer('at').notNull(),
    region: text('region').notNull(),
    says: text('says').$type<UnexplainedFacts['says']>().notNull(),
    why: text('why').notNull(),
    designKey: text('design_key'),
    pageKey: text('page_key'),
    boxX: real('box_x').notNull(),
    boxY: real('box_y').notNull(),
    boxW: real('box_w').notNull(),
    boxH: real('box_h').notNull(),
    pixels: integer('pixels').notNull(),
    differing: integer('differing').notNull(),
    registered: text('registered', {mode: 'json'}).$type<NonNullable<UnexplainedFacts['registered']>>(),
    expectedByChance: real('expected_by_chance').notNull(),
    placed: text('placed').$type<UnexplainedFacts['placed']>().notNull(),
    sourceFile: text('source_file'),
    sourceLine: integer('source_line'),
    sourceColumn: integer('source_column'),
    component: text('component', {mode: 'json'}).$type<NonNullable<UnexplainedFacts['component']>>(),
    pictured: text('pictured').$type<UnexplainedFacts['pictured']>().notNull(),
    pageDigest: text('page_digest'),
    designDigest: text('design_digest'),
    differenceDigest: text('difference_digest'),
  },
  (table) => [
    uniqueIndex('unexplained_region').on(
      table.target,
      table.revision,
      table.region,
      sql`coalesce(${table.designKey}, '')`,
      sql`coalesce(${table.pageKey}, '')`,
      table.boxX,
      table.boxY,
      table.boxW,
      table.boxH,
    ),
    index('unexplained_revision').on(table.revision),
    check('unexplained_place', WHOLE_SOURCE_PLACE),
    check('unexplained_crops', WHOLE_CROPS),
  ],
)

export const readings = sqliteTable(
  'readings',
  {
    run: integer('run_id')
      .primaryKey()
      .references(() => runs.id),
    measured: text('measured', {mode: 'json'}).$type<readonly StatedInterval[]>(),
    unserved: text('unserved', {mode: 'json'}).$type<readonly Unserved[]>().notNull(),
    probes: integer('probes').notNull(),
    bytes: integer('bytes').notNull(),
    reclaimed: integer('reclaimed'),
    at: integer('at').notNull(),
  },
  (table) => [
    index('readings_at').on(table.at),
    check('readings_reclaimed', sql`(${table.measured} is null) = (${table.reclaimed} is not null)`),
  ],
)
