import type {Model} from '../model/ref.js'
import {Clock, Effect, Layer} from 'effect'
import {alias} from 'drizzle-orm/sqlite-core'
import {reuseMachine} from './code-machine.js'
import type {SeenNode} from '../model/nodes.js'
import type {SettledBy} from '../model/code.js'
import type {KeyedFile} from '../model/opening.js'
import type {ObservedRoute} from '../model/route.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {ChosenStrategies} from '../services/chosen.js'
import {mintFingerprint} from '../model/fingerprint.js'
import type {WidthInterval} from '../page/intervals.js'
import {edgeModels, SOLVED_KIND} from '../model/edge.js'
import {objectId, type ObjectTarget} from './objects.js'
import {MappingStore} from '../services/mapping-store.js'
import {Cel, type CelProgram, greps, sift} from './cel.js'
import {comparabilityMachine} from './checkout-machine.js'
import {readReclaimedRows, sweepKeptRows} from './keeping.js'
import {type DesignError, designErrors} from '../errors/errors.js'
import {intervalOfObservation, observationOfWidth} from './seen.js'
import {type StoreDatabase, StoreDb, storeFailed} from './database.js'
import {readingValues, readRecordedReading, sweepReadings} from './readings.js'
import {type Mapping, type Revision, reviveMapping, seenAt} from '../model/mapping.js'
import type {CheckoutTree, ComparabilityOutput, MeasuredAgainst} from '../model/checkout.js'
import {and, countDistinct, desc, eq, gte, isNotNull, isNull, lte, ne, sql} from 'drizzle-orm'
import {findingFacts, findingWrites, unexplainedFacts, unexplainedWrites} from './findings.js'
import type {ChosenStrategies as Chosen, RunFacts, RunPairs, RunScored} from '../model/run.js'
import {BALLOT_RETENTION, DESIGN_RETENTION, OBSERVATION_RETENTION, READING_RETENTION} from '../pairing/retention.js'
import {
  carriedFingerprints,
  type EdgeWrite,
  mappingOfRows,
  reasonColumns,
  rowsOfMapping,
  type SeenPrint,
} from './rows.js'
import {
  keepCheckout,
  markDormantCheckouts,
  measuredAgainst,
  readCheckoutTree,
  readSettledBy,
  treeValues,
} from './checkouts.js'
import {
  assets,
  ballots,
  culled,
  edges,
  findings,
  images,
  objects,
  observations,
  openings,
  readings,
  runs,
  settings,
  targets,
  unexplained,
} from './store-schema.js'
import {
  type AssetFacts,
  type BallotFacts,
  type Banded,
  boxlessBecause,
  type Change,
  type CulledFacts,
  type EdgeFacts,
  type MappingTarget,
  NOTHING_UNEVALUABLE,
  type ObservationFacts,
  ordered,
  paged,
  type Query,
  type StoredFrame,
  StoredRowSchemas,
  type StoredRun,
} from '../model/row.js'

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

const NO_RUN = 0

const NOTHING_COMPARED = 0

const NO_OTHER_REGION = 0

const SAID_REGIONS = 3

const NO_LOSS = 0

type RunTally = {
  readonly deltasReported: number | null
  readonly deltasHonoured: number | null
  readonly deltasViolated: number | null
  readonly deltasAdvisory: number | null
  readonly scoredUnpaired: number | null
}

const NO_TALLY: RunTally = {
  deltasReported: null,
  deltasHonoured: null,
  deltasViolated: null,
  deltasAdvisory: null,
  scoredUnpaired: null,
}

const talliedBy = (scored: RunScored): RunTally => ({
  deltasReported: scored.deltasReported,
  deltasHonoured: scored.deltasHonoured,
  deltasViolated: scored.deltasViolated,
  deltasAdvisory: scored.deltasAdvisory,
  scoredUnpaired: scored.unpaired,
})

const namedRun = (revision: Revision): number => {
  const named = Number.parseInt(revision, 10)
  return Number.isInteger(named) ? named : NO_RUN
}

const nameRun = (run: number): Revision => String(run)

const ONE_TARGET = 1

const NO_OBSERVATIONS: readonly ObservationFacts[] = []

const ROWS_PER_STATEMENT = 64

const chunked = <Row>(rows: readonly Row[]): Row[][] =>
  Array.from({length: Math.ceil(rows.length / ROWS_PER_STATEMENT)}, (_unused, at) =>
    rows.slice(at * ROWS_PER_STATEMENT, (at + ONE_TARGET) * ROWS_PER_STATEMENT),
  )

const findTarget = (
  db: StoreDatabase,
  project: string,
  target: MappingTarget,
): Effect.Effect<number | null, DesignError> =>
  db
    .select({id: targets.id})
    .from(targets)
    .where(
      and(
        eq(targets.project, project),
        eq(targets.route, target.route),
        eq(targets.designFile, target.design.file),
        eq(targets.designNode, target.design.node),
      ),
    )
    .limit(1)
    .pipe(
      Effect.map((found) => found[0]?.id ?? null),
      Effect.mapError(storeFailed),
    )

const keepTarget = (db: StoreDatabase, project: string, target: MappingTarget): Effect.Effect<number, DesignError> =>
  Effect.gen(function* () {
    const found = yield* findTarget(db, project, target)
    if (found !== null) return found
    const made = yield* db
      .insert(targets)
      .values({
        project,
        route: target.route,
        designFile: target.design.file,
        designNode: target.design.node,
      })
      .returning({id: targets.id})
      .pipe(Effect.mapError(storeFailed))
    const id = made[0]?.id
    if (id === undefined) return yield* Effect.fail(designErrors.STORE({detail: 'the target row was not written'}))
    return id
  })

const newestRevision = (db: StoreDatabase, target: number): Effect.Effect<Revision | null, DesignError> =>
  db
    .select({revision: runs.id})
    .from(runs)
    .where(eq(runs.target, target))
    .orderBy(desc(runs.id))
    .limit(1)
    .pipe(
      Effect.map((found) => {
        const newest = found[0]?.revision
        return newest === undefined ? null : nameRun(newest)
      }),
      Effect.mapError(storeFailed),
    )

const readPrints = (
  db: StoreDatabase,
  revision: Revision,
): Effect.Effect<Readonly<Record<string, SeenPrint>>, DesignError> =>
  db
    .select({
      model: objects.model,
      key: objects.key,
      fingerprint: observations.fingerprint,
      appearance: observations.appearance,
    })
    .from(observations)
    .innerJoin(objects, eq(observations.object, objects.id))
    .where(eq(observations.revision, namedRun(revision)))
    .pipe(
      Effect.map((rows) =>
        Object.fromEntries(
          rows.map((row): readonly [string, SeenPrint] => [
            seenAt({model: row.model, key: row.key}),
            {fingerprint: row.fingerprint, appearance: row.appearance},
          ]),
        ),
      ),
      Effect.mapError(storeFailed),
    )

const readRevision = (db: StoreDatabase, target: number, revision: Revision): Effect.Effect<Mapping, DesignError> =>
  Effect.gen(function* () {
    const edgeRows = yield* selectEdges(db, and(eq(edges.target, target), eq(edges.revision, namedRun(revision)))).pipe(
      Effect.map((rows) => rows.map(edgeFacts)),
      Effect.mapError(storeFailed),
    )
    const ballotRows = yield* db
      .select()
      .from(ballots)
      .where(and(eq(ballots.target, target), eq(ballots.revision, namedRun(revision))))
      .orderBy(ballots.seq)
      .pipe(Effect.mapError(storeFailed))
    const prints = yield* readPrints(db, revision)
    const fingerprints = carriedFingerprints({edges: edgeRows, prints})
    const stored = yield* Effect.try({
      try: () => mappingOfRows({edges: edgeRows, ballots: ballotRows, revision, fingerprints}),
      catch: (cause) => designErrors.STORE({detail: readDetail(cause)}),
    })
    return reviveMapping(stored)
  })

const window = (
  input: Query,
  at: typeof edges.at | typeof ballots.at | typeof culled.at | typeof observations.at,
  revision: typeof edges.revision | typeof ballots.revision | typeof culled.revision | typeof observations.revision,
) => [
  input.since === undefined ? undefined : gte(at, input.since),
  input.until === undefined ? undefined : lte(at, input.until),
  input.revision === undefined ? undefined : eq(revision, namedRun(input.revision)),
]

const leftObjects = alias(objects, 'left_objects')

const rightObjects = alias(objects, 'right_objects')

type StoredEdge = {
  readonly edge: typeof edges.$inferSelect
  readonly leftKey: string
  readonly rightKey: string | null
}

type StoredBallot = typeof ballots.$inferSelect

type StoredCulled = typeof culled.$inferSelect

const selectEdges = (db: StoreDatabase, where: ReturnType<typeof and>) =>
  db
    .select({edge: edges, leftKey: leftObjects.key, rightKey: rightObjects.key})
    .from(edges)
    .innerJoin(leftObjects, eq(edges.leftObject, leftObjects.id))
    .leftJoin(rightObjects, eq(edges.rightObject, rightObjects.id))
    .where(where)
    .orderBy(edges.seq)

const edgeFacts = (row: StoredEdge): EdgeFacts => ({
  seq: row.edge.seq,
  revision: nameRun(row.edge.revision),
  at: row.edge.at,
  kind: row.edge.kind,
  leftObject: row.edge.leftObject,
  rightObject: row.edge.rightObject,
  leftKey: row.leftKey,
  rightKey: row.rightKey,
  state: row.edge.state,
  runs: row.edge.runs,
  missing: row.edge.missing,
  relation: row.edge.relation,
  confidence: row.edge.confidence,
  margin: row.edge.margin,
  ...reasonColumns(row.edge.reason, row.edge.reasonDetail),
  movedFrom: row.edge.movedFrom,
  movedWhy: row.edge.movedWhy,
  coverId: row.edge.coverId,
  coverLevel: row.edge.coverLevel,
  refusedTests: row.edge.refusedTests,
  refusedConfidence: row.edge.refusedConfidence,
  refusedMargin: row.edge.refusedMargin,
  refusedWhy: row.edge.refusedWhy,
})

const ballotFacts = (row: StoredBallot): BallotFacts => ({
  seq: row.seq,
  revision: nameRun(row.revision),
  at: row.at,
  kind: row.kind,
  leftKey: row.leftKey,
  candidateKey: row.candidateKey,
  score: row.score,
  terms: row.terms,
  chosen: row.chosen,
})

const culledFacts = (row: StoredCulled): CulledFacts => ({
  seq: row.seq,
  revision: nameRun(row.revision),
  at: row.at,
  kind: row.kind,
  leftKey: row.leftKey,
  candidateKey: row.candidateKey,
  promise: row.promise,
  terms: row.terms,
  rank: row.rank,
  cutoff: row.cutoff,
  kept: row.kept,
  considered: row.considered,
  dropped: row.dropped,
})

type StoredObservation = typeof observations.$inferSelect

const boxed = (row: StoredObservation): boolean =>
  row.boxX !== null && row.boxY !== null && row.boxW !== null && row.boxH !== null

const observationFacts = (input: {
  readonly row: StoredObservation
  readonly key: string
  readonly model: Model
}): ObservationFacts => ({
  object: input.row.object,
  key: input.key,
  model: input.model,
  revision: nameRun(input.row.revision),
  observation: observationOfWidth(input.row.width),
  width: input.row.width,
  widthFrom: input.row.widthFrom,
  widthTo: input.row.widthTo,
  widthFromEdge: input.row.widthFromEdge,
  widthToEdge: input.row.widthToEdge,
  parentKey: input.row.parentKey,
  name: input.row.name,
  boxX: input.row.boxX,
  boxY: input.row.boxY,
  boxW: input.row.boxW,
  boxH: input.row.boxH,
  boxless: boxlessBecause({model: input.model, boxed: boxed(input.row)}),
  text: input.row.text,
  fingerprint: input.row.fingerprint,
  unitKey: input.row.unitKey,
  at: input.row.at,
})

const covering = (width: number) => and(lte(observations.widthFrom, width), gte(observations.widthTo, width))

const byRevisionDescending = desc(observations.revision)

const newestCovering = (input: {
  readonly db: StoreDatabase
  readonly target: number
  readonly width: number
  readonly revision: number | null
}): Effect.Effect<number | null, DesignError> =>
  input.db
    .select({revision: observations.revision})
    .from(observations)
    .innerJoin(runs, eq(observations.revision, runs.id))
    .where(
      and(
        eq(runs.target, input.target),
        covering(input.width),
        input.revision === null ? undefined : eq(observations.revision, input.revision),
      ),
    )
    .orderBy(byRevisionDescending)
    .limit(1)
    .pipe(
      Effect.map((found) => found[0]?.revision ?? null),
      Effect.mapError(storeFailed),
    )

const DESIGN_MODEL: Model = edgeModels(SOLVED_KIND)[0]

const NO_BANDS: readonly WidthInterval[] = []

const newestFrames = (
  rows: readonly {readonly file: string; readonly node: string; readonly width: number | null}[],
): readonly StoredFrame[] => {
  const held = new Map<string, StoredFrame>()
  for (const row of rows) {
    const at = `${row.file}:${row.node}`
    if (held.has(at) || row.width === null) continue
    held.set(at, {design: {file: row.file, node: row.node}, width: row.width})
  }
  return [...held.values()]
}

type StoredRunRow = typeof runs.$inferSelect

type SettingsRow = typeof settings.$inferSelect

const runFacts = (
  row: StoredRunRow,
  configuration: SettingsRow,
  where: {readonly route: string; readonly design: MappingTarget['design']},
): StoredRun => ({
  id: row.id,
  revision: nameRun(row.id),
  at: row.at,
  observation: row.observation,
  route: where.route,
  designFile: where.design.file,
  designNode: where.design.node,
  widthProbes: row.widthProbes,
  designHash: row.designHash,
  pageHash: row.pageHash,
  strategyNearness: configuration.nearness,
  strategyAssignment: configuration.assignment,
  strategyText: configuration.textStrategy,
  strategyStructure: configuration.structure,
  strategyNaming: configuration.naming,
  channelOrder: configuration.channelOrder,
  alignmentPx: configuration.alignmentPx,
  placementPercentOfSeparation: configuration.placementPercentOfSeparation,
  lengthPx: configuration.lengthPx,
  angleDegrees: configuration.angleDegrees,
  areaOverlapPercent: configuration.areaOverlapPercent,
  flatAreaDeltaE2000: configuration.flatAreaDeltaE2000,
  provisionalTextAndEdgeDeltaE2000: configuration.provisionalTextAndEdgeDeltaE2000,
  boundNotationDeltaE2000: configuration.boundNotationDeltaE2000,
  groupingWinsByRatio: configuration.groupingWinsByRatio,
  outrankedBy: configuration.outrankedBy,
  pairingNearestRatio: configuration.pairingNearestRatio,
  missingCost: configuration.missingCost,
  extraCost: configuration.extraCost,
  wrapperOpenCost: configuration.wrapperOpenCost,
  wrapperExtendCost: configuration.wrapperExtendCost,
  reportWhenExpectedByChanceBelow: configuration.reportWhenExpectedByChanceBelow,
  bandIncumbent: configuration.bandIncumbent,
  bandMargin: configuration.bandMargin,
  bandConfidence: configuration.bandConfidence,
  bandScored: configuration.bandScored,
  bandMint: configuration.bandMint,
  bandRetire: configuration.bandRetire,
  pairsMatched: row.pairsMatched,
  pairsTentative: row.pairsTentative,
  pairsLost: row.pairsLost,
  pairsOrphaned: row.pairsOrphaned,
  deltasReported: row.deltasReported,
  deltasHonoured: row.deltasHonoured,
  deltasViolated: row.deltasViolated,
  deltasAdvisory: row.deltasAdvisory,
  scoredUnpaired: row.scoredUnpaired,
  designMs: row.designMs,
  measureMs: row.measureMs,
  pairMs: row.pairMs,
  totalMs: row.totalMs,
  traceId: row.traceId,
  checkout: row.checkout,
  branch: row.branch,
  head: row.head,
  dirty: row.dirty,
  treeUnread: row.treeUnread,
  codeVersion: row.codeVersion,
  codeCommit: row.codeCommit,
  codeDirty: row.codeDirty,
  codeUnread: row.codeUnread,
  ballotsReclaimed: row.ballotsReclaimed,
  observationsReclaimed: row.observationsReclaimed,
})

const runWindow = (input: Query) => [
  input.since === undefined ? undefined : gte(runs.at, input.since),
  input.until === undefined ? undefined : lte(runs.at, input.until),
  input.revision === undefined ? undefined : eq(runs.id, namedRun(input.revision)),
]

const assetWindow = (input: Query) => [
  input.since === undefined ? undefined : gte(assets.at, input.since),
  input.until === undefined ? undefined : lte(assets.at, input.until),
  input.revision === undefined ? undefined : eq(assets.run, namedRun(input.revision)),
]

const assetFacts = (row: {
  readonly asset: typeof assets.$inferSelect
  readonly width: number
  readonly height: number
  readonly bytes: number
}): AssetFacts => ({
  seq: row.asset.seq,
  digest: row.asset.digest,
  role: row.asset.role,
  producer: row.asset.producer ?? 'unknown',
  revision: row.asset.run === null ? null : nameRun(row.asset.run),
  region: row.asset.region,
  picturedNode: row.asset.picturedNode,
  file: row.asset.file,
  node: row.asset.node,
  render: row.asset.render,
  scale: row.asset.scale,
  width: row.width,
  height: row.height,
  bytes: row.bytes,
  reclaimed: row.asset.reclaimed,
  at: row.asset.at,
})

const findingWindow = (input: Query) => [
  input.since === undefined ? undefined : gte(findings.at, input.since),
  input.until === undefined ? undefined : lte(findings.at, input.until),
  input.revision === undefined ? undefined : eq(findings.revision, namedRun(input.revision)),
]

const unexplainedWindow = (input: Query) => [
  input.since === undefined ? undefined : gte(unexplained.at, input.since),
  input.until === undefined ? undefined : lte(unexplained.at, input.until),
  input.revision === undefined ? undefined : eq(unexplained.revision, namedRun(input.revision)),
]

const pairsOfRows = (rows: readonly EdgeWrite[]): RunPairs => ({
  matched: rows.filter((row) => row.state === 'matched').length,
  tentative: rows.filter((row) => row.state === 'tentative').length,
  lost: rows.filter((row) => row.state === 'lost').length,
  orphaned: rows.filter((row) => row.state === 'orphan').length,
})

const bandExpression = (bounds: readonly number[]) =>
  sql.join(
    [
      sql`case`,
      ...bounds.map((bound, at) => sql`when ${edges.margin} < ${bound} then ${at}`),
      sql`else ${bounds.length} end`,
    ],
    sql` `,
  )

const foldBands = (
  bounds: readonly number[],
  tallies: readonly {
    readonly band: number
    readonly state: string | null
    readonly pairs: number
    readonly ballots: number
  }[],
): readonly Banded[] =>
  [...bounds, Number.NaN].map((_bound, at): Banded => {
    const mine = tallies.filter((tally) => tally.band === at)
    const pairs = mine.reduce((total, tally) => total + tally.pairs, 0)
    const matched = mine.filter((tally) => tally.state === 'matched').reduce((total, tally) => total + tally.pairs, 0)
    return {
      from: at === 0 ? null : (bounds[at - 1] ?? null),
      to: bounds[at] ?? null,
      pairs,
      matched,
      ballots: mine.reduce((total, tally) => total + tally.ballots, 0),
      share: pairs === 0 ? 0 : matched / pairs,
    }
  })

const factsAt = (
  db: StoreDatabase,
  target: number,
  revision: Revision,
): Effect.Effect<readonly EdgeFacts[], DesignError> =>
  selectEdges(db, and(eq(edges.target, target), eq(edges.revision, namedRun(revision)))).pipe(
    Effect.map((rows) => rows.map(edgeFacts)),
    Effect.mapError(storeFailed),
  )

const chosenStrategies = (configuration: SettingsRow): Chosen => ({
  nearness: configuration.nearness,
  assignment: configuration.assignment,
  text: configuration.textStrategy,
  structure: configuration.structure,
  naming: configuration.naming,
})

const WITHOUT_STRATEGIES = {id: '', nearness: '', assignment: '', textStrategy: '', structure: '', naming: ''}

const toleranceFingerprint = (configuration: SettingsRow): string =>
  mintFingerprint({...configuration, ...WITHOUT_STRATEGIES})

const settledUnder = (db: StoreDatabase, revision: Revision) =>
  db
    .select()
    .from(runs)
    .innerJoin(settings, eq(runs.settings, settings.id))
    .where(eq(runs.id, namedRun(revision)))
    .limit(ONE_TARGET)
    .pipe(
      Effect.map((found) => found[0] ?? null),
      Effect.mapError(storeFailed),
    )

const runMeasuredAgainst = (
  db: StoreDatabase,
  revision: Revision,
): Effect.Effect<MeasuredAgainst | null, DesignError> =>
  settledUnder(db, revision).pipe(
    Effect.map((joined) =>
      joined === null
        ? null
        : measuredAgainst({
            ...joined.runs,
            strategies: chosenStrategies(joined.settings),
            tolerances: toleranceFingerprint(joined.settings),
          }),
    ),
  )

type SettledRun = {readonly code: SettledBy; readonly strategies: Chosen}

const runSettledBy = (db: StoreDatabase, revision: Revision): Effect.Effect<SettledRun | null, DesignError> =>
  settledUnder(db, revision).pipe(
    Effect.map((joined) =>
      joined === null
        ? null
        : {
            code: {
              version: joined.runs.codeVersion,
              commit: joined.runs.codeCommit,
              dirty: joined.runs.codeDirty,
              unread: joined.runs.codeUnread,
            },
            strategies: chosenStrategies(joined.settings),
          },
    ),
  )

const sayNoRunNamesIt = (revision: Revision): string =>
  `no run row names revision ${revision}, so the code that settled that pairing cannot be read`

const readComparability = (
  db: StoreDatabase,
  from: Revision,
  to: Revision,
): Effect.Effect<ComparabilityOutput, DesignError> =>
  Effect.gen(function* compared() {
    const one = yield* runMeasuredAgainst(db, from)
    const other = yield* runMeasuredAgainst(db, to)
    const missing = [
      one === null ? `run ${from} was never written` : null,
      other === null ? `run ${to} was never written` : null,
    ].filter((why) => why !== null)
    if (one === null || other === null) return {state: 'incomparable', why: missing}
    return comparabilityMachine({one, other})
  })

const readNode = (facts: EdgeFacts) => `${facts.kind}|${facts.leftKey}|${facts.rightKey ?? ''}`

const edgeMark = (facts: EdgeFacts) =>
  [facts.state, facts.kind, facts.rightKey, facts.confidence, facts.margin].join('|')

const changesBetween = (before: readonly EdgeFacts[], after: readonly EdgeFacts[]): readonly Change[] => {
  const was = new Map(before.map((facts) => [readNode(facts), facts]))
  const now = new Map(after.map((facts) => [readNode(facts), facts]))
  const nodes = [...new Set([...was.keys(), ...now.keys()])].toSorted()
  return nodes.flatMap((node): readonly Change[] => {
    const one = was.get(node) ?? null
    const other = now.get(node) ?? null
    if (one !== null && other !== null && edgeMark(one) === edgeMark(other)) return []
    const facts = one ?? other
    if (facts === null) return []
    return [{node: {model: edgeModels(facts.kind)[0], key: facts.leftKey}, was: one, now: other}]
  })
}

type ObjectWrite = {readonly id: string; readonly model: SeenNode['model']; readonly key: string}

const objectWrites = (input: {
  readonly target: ObjectTarget
  readonly nodes: readonly SeenNode[]
  readonly mapping: Mapping
}): readonly ObjectWrite[] => {
  const held = new Map<string, ObjectWrite>()
  const hold = (model: SeenNode['model'], key: string) => {
    const id = objectId({target: input.target, model, key})
    held.set(id, {id, model, key})
  }
  for (const node of input.nodes) hold(node.model, node.key)
  for (const entry of input.mapping.standings) {
    hold(entry.at.left.model, entry.at.left.key)
    if (entry.at.right !== null) hold(entry.at.right.model, entry.at.right.key)
  }
  for (const edge of input.mapping.edges) {
    hold(edge.left.model, edge.left.key)
    hold(edge.right.model, edge.right.key)
  }
  return [...held.values()]
}

const settingsContent = (run: RunFacts) => ({
  nearness: run.strategies.nearness,
  assignment: run.strategies.assignment,
  textStrategy: run.strategies.text,
  structure: run.strategies.structure,
  naming: run.strategies.naming,
  channelOrder: run.tolerances.channelOrder.join(','),
  alignmentPx: run.tolerances.alignmentPx,
  placementPercentOfSeparation: run.tolerances.placementPercentOfSeparation,
  lengthPx: run.tolerances.lengthPx,
  angleDegrees: run.tolerances.angleDegrees,
  areaOverlapPercent: run.tolerances.areaOverlapPercent,
  flatAreaDeltaE2000: run.tolerances.color.flatAreaDeltaE2000,
  provisionalTextAndEdgeDeltaE2000: run.tolerances.color.provisionalTextAndEdgeDeltaE2000,
  boundNotationDeltaE2000: run.tolerances.color.boundNotationDeltaE2000,
  groupingWinsByRatio: run.tolerances.spacing.groupingWinsByRatio,
  outrankedBy: run.tolerances.spacing.outrankedBy,
  pairingNearestRatio: run.tolerances.pairingNearestRatio,
  missingCost: run.tolerances.asymmetry.missingCost,
  extraCost: run.tolerances.asymmetry.extraCost,
  wrapperOpenCost: run.tolerances.wrapper.openCost,
  wrapperExtendCost: run.tolerances.wrapper.extendCost,
  reportWhenExpectedByChanceBelow: run.tolerances.reportWhenExpectedByChanceBelow,
  bandIncumbent: run.band.incumbent,
  bandMargin: run.band.margin,
  bandConfidence: run.band.confidence,
  bandScored: run.band.scored,
  bandMint: run.band.mint,
  bandRetire: run.band.retire,
})

type SettingsContent = ReturnType<typeof settingsContent>

const settingsValues = (run: RunFacts) => {
  const content = settingsContent(run)
  return {id: mintFingerprint(content), ...content}
}

const sameSettings = (content: SettingsContent) =>
  and(
    eq(settings.nearness, content.nearness),
    eq(settings.assignment, content.assignment),
    eq(settings.textStrategy, content.textStrategy),
    eq(settings.structure, content.structure),
    eq(settings.naming, content.naming),
    eq(settings.channelOrder, content.channelOrder),
    eq(settings.alignmentPx, content.alignmentPx),
    eq(settings.placementPercentOfSeparation, content.placementPercentOfSeparation),
    eq(settings.lengthPx, content.lengthPx),
    eq(settings.angleDegrees, content.angleDegrees),
    eq(settings.areaOverlapPercent, content.areaOverlapPercent),
    eq(settings.flatAreaDeltaE2000, content.flatAreaDeltaE2000),
    eq(settings.provisionalTextAndEdgeDeltaE2000, content.provisionalTextAndEdgeDeltaE2000),
    eq(settings.boundNotationDeltaE2000, content.boundNotationDeltaE2000),
    eq(settings.groupingWinsByRatio, content.groupingWinsByRatio),
    eq(settings.outrankedBy, content.outrankedBy),
    eq(settings.pairingNearestRatio, content.pairingNearestRatio),
    eq(settings.missingCost, content.missingCost),
    eq(settings.extraCost, content.extraCost),
    eq(settings.wrapperOpenCost, content.wrapperOpenCost),
    eq(settings.wrapperExtendCost, content.wrapperExtendCost),
    eq(settings.reportWhenExpectedByChanceBelow, content.reportWhenExpectedByChanceBelow),
    eq(settings.bandIncumbent, content.bandIncumbent),
    eq(settings.bandMargin, content.bandMargin),
    eq(settings.bandConfidence, content.bandConfidence),
    eq(settings.bandScored, content.bandScored),
    eq(settings.bandMint, content.bandMint),
    eq(settings.bandRetire, content.bandRetire),
  )

const runValues = (input: {
  readonly target: number
  readonly settings: string
  readonly observation: string
  readonly run: RunFacts
  readonly pairs: RunPairs
  readonly checkout: string
  readonly tree: CheckoutTree
  readonly code: SettledBy
  readonly at: number
}) => ({
  target: input.target,
  checkout: input.checkout,
  ...treeValues(input.tree),
  codeVersion: input.code.version,
  codeCommit: input.code.commit,
  codeDirty: input.code.dirty,
  codeUnread: input.code.unread,
  settings: input.settings,
  observation: input.observation,
  designHash: input.run.designHash,
  pageHash: input.run.pageHash,
  pairsMatched: input.pairs.matched,
  pairsTentative: input.pairs.tentative,
  pairsLost: input.pairs.lost,
  pairsOrphaned: input.pairs.orphaned,
  designMs: input.run.timings.designMs,
  measureMs: input.run.timings.measureMs,
  pairMs: input.run.timings.pairMs,
  totalMs: input.run.timings.totalMs,
  traceId: input.run.traceId,
  widthProbes: input.run.widthProbes,
  at: input.at,
})

export const mappingStoreLayer = (project: string) =>
  Layer.effect(MappingStore)(
    Effect.gen(function* () {
      const db = yield* StoreDb
      const cel = yield* Cel
      const chosen = yield* ChosenStrategies
      const code = yield* readSettledBy()
      yield* Log.info('design store names the code that settles the pairings it writes', {
        version: code.version,
        commit: code.commit,
        dirty: code.dirty,
        unread: code.unread,
      })

      const read: MappingStore['read'] = (input) =>
        Effect.gen(function* () {
          const target = yield* findTarget(db, project, input)
          if (target === null) return null
          const revision = yield* newestRevision(db, target)
          yield* Log.debug('design store read a mapping', {route: input.route, revision})
          return revision === null ? null : yield* readRevision(db, target, revision)
        })

      const designsFor: MappingStore['designsFor'] = (route) =>
        db
          .selectDistinct({file: targets.designFile, node: targets.designNode})
          .from(targets)
          .where(and(eq(targets.project, project), eq(targets.route, route)))
          .orderBy(desc(targets.id))
          .pipe(
            Effect.mapError((cause) => designErrors.STORE({detail: readDetail(cause)})),
            Effect.map((found) => found.map((one) => ({file: one.file, node: one.node}))),
          )

      const designOfRevision: MappingStore['designOfRevision'] = (input) =>
        db
          .select({file: targets.designFile, node: targets.designNode})
          .from(runs)
          .innerJoin(targets, eq(runs.target, targets.id))
          .where(
            and(eq(targets.project, project), eq(targets.route, input.route), eq(runs.id, namedRun(input.revision))),
          )
          .pipe(
            Effect.mapError(storeFailed),
            Effect.map((found) => {
              const named = found[0]
              return named === undefined ? null : {file: named.file, node: named.node}
            }),
          )

      const readFrames: MappingStore['readFrames'] = (route) =>
        db
          .select({file: targets.designFile, node: targets.designNode, width: observations.boxW})
          .from(observations)
          .innerJoin(runs, eq(observations.revision, runs.id))
          .innerJoin(targets, eq(runs.target, targets.id))
          .innerJoin(objects, eq(objects.id, observations.object))
          .where(
            and(
              eq(targets.project, project),
              eq(targets.route, route),
              eq(objects.model, DESIGN_MODEL),
              isNull(observations.parentKey),
              isNotNull(observations.boxW),
            ),
          )
          .orderBy(byRevisionDescending)
          .pipe(
            Effect.mapError(storeFailed),
            Effect.map((found) => newestFrames(found)),
          )

      const readBands: MappingStore['readBands'] = (input) =>
        Effect.gen(function* () {
          const target = yield* findTarget(db, project, input)
          if (target === null) return NO_BANDS
          const found = yield* db
            .selectDistinct({
              width: observations.width,
              from: observations.widthFrom,
              to: observations.widthTo,
              fromEdge: observations.widthFromEdge,
              toEdge: observations.widthToEdge,
            })
            .from(observations)
            .innerJoin(runs, eq(observations.revision, runs.id))
            .where(and(eq(runs.target, target), eq(observations.revision, namedRun(input.revision))))
            .pipe(Effect.mapError(storeFailed))
          return found.map((row): WidthInterval => ({
            width: row.width,
            from: row.from,
            to: row.to,
            fromEdge: row.fromEdge,
            toEdge: row.toEdge,
          }))
        })

      const observedRoutes: MappingStore['observedRoutes'] = () =>
        db
          .selectDistinct({route: targets.route, name: observations.name})
          .from(observations)
          .innerJoin(objects, eq(observations.object, objects.id))
          .innerJoin(runs, eq(observations.revision, runs.id))
          .innerJoin(targets, eq(runs.target, targets.id))
          .where(
            and(
              eq(targets.project, project),
              eq(objects.model, 'com'),
              isNull(observations.parentKey),
              isNotNull(observations.name),
            ),
          )
          .orderBy(targets.route, observations.name)
          .pipe(
            Effect.map((rows) => {
              const held = new Map<string, string[]>()
              for (const row of rows) {
                if (row.name === null) continue
                const components = held.get(row.route) ?? []
                held.set(row.route, components)
                components.push(row.name)
              }
              return [...held.entries()].map(([route, components]): ObservedRoute => ({route, components}))
            }),
            Effect.mapError(storeFailed),
          )

      const seen: MappingStore['seen'] = (input) =>
        Effect.gen(function* () {
          const target = yield* findTarget(db, project, input)
          if (target === null) return {}
          const revision = yield* newestRevision(db, target)
          if (revision === null) return {}
          const prints = yield* readPrints(db, revision)
          return Object.fromEntries(
            Object.entries(prints).flatMap(([at, print]): readonly (readonly [string, string])[] =>
              print.fingerprint === null ? [] : [[at, print.fingerprint]],
            ),
          )
        })

      const write: MappingStore['write'] = (input) =>
        Effect.gen(function* () {
          const target = yield* keepTarget(db, project, input)
          const place = yield* keepCheckout({db, path: project})
          const tree = yield* readCheckoutTree(project)
          const stamped = yield* Clock.currentTimeMillis
          const {observation} = input
          const interval = input.interval ?? intervalOfObservation(observation)
          if (interval === null)
            return yield* Effect.fail(designErrors.STORE({detail: 'the observation names no width'}))
          const objectScope: ObjectTarget = {project, route: input.route, design: input.design}
          const rows = yield* Effect.try({
            try: () => rowsOfMapping(input.mapping, objectScope),
            catch: (cause) => designErrors.STORE({detail: readDetail(cause)}),
          })
          const known = objectWrites({target: objectScope, nodes: input.nodes, mapping: input.mapping})
          const revision = yield* db
            .transaction((tx) =>
              Effect.gen(function* () {
                for (const batch of chunked(known))
                  yield* tx
                    .insert(objects)
                    .values(batch.map((one) => ({...one, firstSeen: stamped, lastSeen: stamped})))
                    .onConflictDoUpdate({target: objects.id, set: {lastSeen: stamped}})
                const configuration = settingsValues(input.run)
                yield* tx.insert(settings).values(configuration).onConflictDoNothing()
                const held = yield* tx.select({id: settings.id}).from(settings).where(sameSettings(configuration))
                const shared = held[0]?.id
                if (shared === undefined)
                  return yield* Effect.fail(designErrors.STORE({detail: 'the settings row was not written'}))
                const made = yield* tx
                  .insert(runs)
                  .values(
                    runValues({
                      target,
                      settings: shared,
                      observation,
                      run: input.run,
                      pairs: pairsOfRows(rows.filter((row) => row.kind === SOLVED_KIND)),
                      checkout: place.id,
                      tree,
                      code,
                      at: stamped,
                    }),
                  )
                  .returning({id: runs.id})
                const minted = made[0]?.id
                if (minted === undefined)
                  return yield* Effect.fail(designErrors.STORE({detail: 'the run row was not written'}))
                const named = nameRun(minted)
                const sightings = input.nodes.map((node) => ({
                  object: objectId({target: objectScope, model: node.model, key: node.key}),
                  revision: minted,
                  width: interval.width,
                  widthFrom: interval.from,
                  widthTo: interval.to,
                  widthFromEdge: interval.fromEdge,
                  widthToEdge: interval.toEdge,
                  parentKey: node.parentKey,
                  name: node.name,
                  boxX: node.box?.x ?? null,
                  boxY: node.box?.y ?? null,
                  boxW: node.box?.w ?? null,
                  boxH: node.box?.h ?? null,
                  text: node.text,
                  fingerprint: node.fingerprint,
                  appearance: node.appearance,
                  unitKey: node.unitKey,
                  at: stamped,
                }))
                for (const batch of chunked(sightings)) yield* tx.insert(observations).values(batch)
                for (const batch of chunked(rows))
                  yield* tx.insert(edges).values(
                    batch.map(({ballots: _cast, leftKey: _left, rightKey: _right, ...row}) => ({
                      ...row,
                      target,
                      revision: minted,
                      at: stamped,
                    })),
                  )
                const cast = rows.flatMap((row) =>
                  row.ballots.map((ballot) => ({
                    target,
                    revision: minted,
                    at: stamped,
                    kind: row.kind,
                    leftKey: row.leftKey,
                    candidateKey: ballot.candidate.key,
                    score: ballot.score.total,
                    terms: ballot.score.terms,
                    chosen: ballot.chosen,
                  })),
                )
                for (const batch of chunked(cast)) yield* tx.insert(ballots).values(batch)
                const unoffered = input.culled.map((one) => ({
                  target,
                  revision: minted,
                  at: stamped,
                  kind: SOLVED_KIND,
                  leftKey: one.left.key,
                  candidateKey: one.candidate.key,
                  promise: one.promise,
                  terms: one.terms,
                  rank: one.rank,
                  cutoff: one.cutoff,
                  kept: one.kept,
                  considered: one.considered,
                  dropped: one.dropped,
                }))
                for (const batch of chunked(unoffered)) yield* tx.insert(culled).values(batch)
                if (input.said !== null)
                  yield* tx.insert(readings).values(readingValues({run: minted, said: input.said, at: stamped}))
                return named
              }),
            )
            .pipe(Effect.mapError(storeFailed))
          yield* Log.debug('design store wrote a mapping', {
            route: input.route,
            revision,
            observation,
            objectRows: known.length,
            observationRows: input.nodes.length,
            edgeRows: rows.length,
            recordedIntervals: input.said?.measured.length ?? null,
            checkout: place.id,
            head: tree.state === 'read' ? tree.head : null,
            dirty: tree.state === 'read' ? tree.dirty : null,
            treeUnread: tree.state === 'read' ? null : tree.why,
          })
          return revision
        })

      const recorded: MappingStore['recorded'] = (input) => readRecordedReading({db, project, route: input.route})

      const sweepRecorded: MappingStore['sweepReadings'] = (input) =>
        sweepReadings({db, retention: READING_RETENTION, plan: input.plan})

      const sweepKept: MappingStore['sweepKept'] = (input) =>
        Effect.gen(function* swept() {
          const now = yield* Clock.currentTimeMillis
          yield* markDormantCheckouts({db, before: now, plan: input.plan})
          return yield* sweepKeptRows({
            db,
            ballots: BALLOT_RETENTION,
            observations: OBSERVATION_RETENTION,
            designs: DESIGN_RETENTION,
            plan: input.plan,
          })
        })

      const reclaimedRows: MappingStore['reclaimedRows'] = (input) =>
        readReclaimedRows({db, revision: input.revision, of: input.of})

      const readOpenings: MappingStore['openings'] = (file) =>
        db
          .select()
          .from(openings)
          .where(and(eq(openings.project, project), eq(openings.file, file)))
          .limit(1)
          .pipe(
            Effect.map((found): KeyedFile | null => {
              const row = found[0]
              return row === undefined ? null : {file: row.file, openings: row.keys}
            }),
            Effect.mapError(storeFailed),
          )

      const keep: MappingStore['keep'] = (input) =>
        Effect.flatMap(Clock.currentTimeMillis, (at) =>
          db
            .insert(openings)
            .values({project, file: input.file, keys: input.keyed.openings, at})
            .onConflictDoUpdate({
              target: [openings.project, openings.file],
              set: {keys: input.keyed.openings, at},
            })
            .pipe(Effect.asVoid, Effect.mapError(storeFailed)),
        )

      const paging = <Row extends Readonly<Record<string, unknown>>>(input: {
        readonly rows: readonly Row[]
        readonly program: CelProgram | null
        readonly query: Query
      }) =>
        Effect.map(
          sift({
            cel,
            program: input.program,
            rows: input.rows.filter((row) => greps({row, text: input.query.grep})),
          }),
          (sifted) =>
            paged({
              results: ordered(sifted.kept, input.query.sort),
              limit: input.query.limit,
              cursor: input.query.cursor,
              unevaluable: sifted.unevaluable,
            }),
        )

      const rowsWhere = <Row extends Readonly<Record<string, unknown>>>(input: {
        readonly from: keyof typeof StoredRowSchemas
        readonly query: MappingTarget & Query
        readonly read: (target: number) => Effect.Effect<readonly Row[], DesignError>
      }) =>
        Effect.gen(function* () {
          const {from, query} = input
          const program = yield* cel.compile({part: 'where', from, schema: StoredRowSchemas[from]}, query.where)
          const target = yield* findTarget(db, project, query)
          if (target === null) return {results: [], total: 0, next: null, unevaluable: NOTHING_UNEVALUABLE}
          const rows = yield* input.read(target)
          return yield* paging({rows, program, query})
        })

      const edgesWhere: MappingStore['edgesWhere'] = (input) =>
        rowsWhere({
          from: 'edges',
          query: input,
          read: (target) =>
            selectEdges(db, and(eq(edges.target, target), ...window(input, edges.at, edges.revision))).pipe(
              Effect.mapError(storeFailed),
              Effect.map((rows) => rows.map(edgeFacts)),
            ),
        })

      const ballotsWhere: MappingStore['ballotsWhere'] = (input) =>
        rowsWhere({
          from: 'ballots',
          query: input,
          read: (target) =>
            db
              .select()
              .from(ballots)
              .where(and(eq(ballots.target, target), ...window(input, ballots.at, ballots.revision)))
              .pipe(
                Effect.mapError(storeFailed),
                Effect.map((rows) => rows.map(ballotFacts)),
              ),
        })

      const culledWhere: MappingStore['culledWhere'] = (input) =>
        rowsWhere({
          from: 'culled',
          query: input,
          read: (target) =>
            db
              .select()
              .from(culled)
              .where(and(eq(culled.target, target), ...window(input, culled.at, culled.revision)))
              .pipe(
                Effect.mapError(storeFailed),
                Effect.map((rows) => rows.map(culledFacts)),
              ),
        })

      const runsWhere: MappingStore['runsWhere'] = (input) =>
        rowsWhere({
          from: 'runs',
          query: input,
          read: (target) =>
            db
              .select()
              .from(runs)
              .innerJoin(settings, eq(runs.settings, settings.id))
              .where(and(eq(runs.target, target), ...runWindow(input)))
              .pipe(
                Effect.mapError(storeFailed),
                Effect.map((rows) => rows.map((joined) => runFacts(joined.runs, joined.settings, input))),
              ),
        })

      const observationsWhere: MappingStore['observationsWhere'] = (input) =>
        rowsWhere({
          from: 'observations',
          query: input,
          read: (target) =>
            Effect.gen(function* () {
              const asked = input.revision === undefined ? null : namedRun(input.revision)
              const covered =
                input.width === undefined
                  ? null
                  : yield* newestCovering({db, target, width: input.width, revision: asked})
              if (input.width !== undefined && covered === null) return NO_OBSERVATIONS
              const rows = yield* db
                .select()
                .from(observations)
                .innerJoin(runs, eq(observations.revision, runs.id))
                .innerJoin(objects, eq(objects.id, observations.object))
                .where(
                  and(
                    eq(runs.target, target),
                    input.width === undefined ? undefined : covering(input.width),
                    covered === null ? undefined : eq(observations.revision, covered),
                    ...window(input, observations.at, observations.revision),
                  ),
                )
                .orderBy(observations.object)
                .pipe(Effect.mapError(storeFailed))
              return rows.map((joined) =>
                observationFacts({row: joined.observations, key: joined.objects.key, model: joined.objects.model}),
              )
            }),
        })

      const assetsWhere: MappingStore['assetsWhere'] = (input) =>
        rowsWhere({
          from: 'assets',
          query: input,
          read: (target) =>
            db
              .select({asset: assets, width: images.width, height: images.height, bytes: images.bytes})
              .from(assets)
              .innerJoin(runs, eq(assets.run, runs.id))
              .innerJoin(images, eq(assets.digest, images.digest))
              .where(and(eq(runs.target, target), ...assetWindow(input)))
              .pipe(
                Effect.mapError(storeFailed),
                Effect.map((rows) => rows.map(assetFacts)),
              ),
        })

      const findingsWhere: MappingStore['findingsWhere'] = (input) =>
        rowsWhere({
          from: 'findings',
          query: input,
          read: (target) =>
            db
              .select()
              .from(findings)
              .where(and(eq(findings.target, target), ...findingWindow(input)))
              .orderBy(findings.seq)
              .pipe(
                Effect.mapError(storeFailed),
                Effect.map((rows) => rows.map((row) => findingFacts(row, nameRun(row.revision)))),
              ),
        })

      const unexplainedWhere: MappingStore['unexplainedWhere'] = (input) =>
        rowsWhere({
          from: 'unexplained',
          query: input,
          read: (target) =>
            db
              .select()
              .from(unexplained)
              .where(and(eq(unexplained.target, target), ...unexplainedWindow(input)))
              .orderBy(unexplained.seq)
              .pipe(
                Effect.mapError(storeFailed),
                Effect.map((rows) => rows.map((row) => unexplainedFacts(row, nameRun(row.revision)))),
              ),
        })

      const scored: MappingStore['scored'] = (input) =>
        Effect.gen(function* () {
          if (input.readings === NOTHING_COMPARED) {
            yield* Log.warn(
              'design store was asked to score a check that compared the page against the design at no width, and wrote neither the tally nor the findings, because a run that compared nothing cannot replace what an earlier run of the same revision concluded',
              {
                route: input.route,
                revision: input.revision,
                region: input.region,
                pairs: input.pairs,
                causes: input.concluded.readings.length,
                regions: input.concluded.unexplained.length,
              },
            )
            return
          }
          const target = yield* findTarget(db, project, input)
          if (target === null) {
            yield* Log.warn(
              'design store was asked to score a route and a design it holds no target for, and wrote neither the tally nor the findings',
              {
                route: input.route,
                revision: input.revision,
                region: input.region,
                deltasReported: input.scored.deltasReported,
                causes: input.concluded.readings.length,
                regions: input.concluded.unexplained.length,
              },
            )
            return
          }
          const inRegion = new Set(input.regionKeys)
          const written = yield* db
            .select({key: leftObjects.key})
            .from(edges)
            .innerJoin(leftObjects, eq(edges.leftObject, leftObjects.id))
            .where(
              and(eq(edges.target, target), eq(edges.revision, namedRun(input.revision)), eq(edges.kind, SOLVED_KIND)),
            )
            .pipe(Effect.mapError(storeFailed))
          const held = written.filter((row) => inRegion.has(row.key)).length
          if (held !== input.pairs) {
            yield* Log.warn(
              'design store holds a different number of pairs in the region than the check scored there, so it wrote neither the tally nor the findings of that check',
              {
                route: input.route,
                revision: input.revision,
                region: input.region,
                regionNodes: inRegion.size,
                heldInRevision: written.length,
                held,
                scored: input.pairs,
                deltasReported: input.scored.deltasReported,
                causes: input.concluded.readings.length,
                regions: input.concluded.unexplained.length,
              },
            )
            return
          }
          const revision = namedRun(input.revision)
          const stamped = yield* Clock.currentTimeMillis
          const filed = {target, revision, region: input.region, at: stamped}
          const concluded = findingWrites({filed, readings: input.concluded.readings})
          const regions = unexplainedWrites({filed, regions: input.concluded.unexplained})
          const of = (table: typeof findings | typeof unexplained) =>
            and(eq(table.target, target), eq(table.revision, revision), eq(table.region, input.region))
          const besides = (table: typeof findings | typeof unexplained) =>
            and(eq(table.target, target), eq(table.revision, revision), ne(table.region, input.region))
          const heldElsewhere = yield* db
            .transaction((tx) =>
              Effect.gen(function* () {
                yield* tx.delete(findings).where(of(findings))
                yield* tx.delete(unexplained).where(of(unexplained))
                for (const batch of chunked(concluded.rows)) yield* tx.insert(findings).values(batch)
                for (const batch of chunked(regions.rows)) yield* tx.insert(unexplained).values(batch)
                const departures = yield* tx
                  .selectDistinct({region: findings.region})
                  .from(findings)
                  .where(besides(findings))
                const unaccounted = yield* tx
                  .selectDistinct({region: unexplained.region})
                  .from(unexplained)
                  .where(besides(unexplained))
                const elsewhere = [...new Set([...departures, ...unaccounted].map((row) => row.region))]
                yield* tx
                  .update(runs)
                  .set(elsewhere.length === NO_OTHER_REGION ? talliedBy(input.scored) : NO_TALLY)
                  .where(and(eq(runs.target, target), eq(runs.id, revision)))
                return elsewhere
              }),
            )
            .pipe(Effect.mapError(storeFailed), Effect.uninterruptible)
          yield* Log.debug('design store wrote what a check concluded, and says in tally what it did with the tally', {
            route: input.route,
            revision: input.revision,
            region: input.region,
            deltasReported: input.scored.deltasReported,
            findingRows: concluded.rows.length,
            unexplainedRows: regions.rows.length,
            tally: heldElsewhere.length === NO_OTHER_REGION ? 'written' : 'cleared',
          })
          if (heldElsewhere.length > NO_OTHER_REGION)
            yield* Log.warn(
              'design store scored one region of a revision whose findings cover other regions too, and cleared the run tally instead of letting this region stand for the run, because the run row holds one tally and the findings it would describe are the findings of every region: count the findings rows of the region you mean',
              {
                route: input.route,
                revision: input.revision,
                region: input.region,
                regionsHeldElsewhere: heldElsewhere.length,
                examples: heldElsewhere.slice(NO_OTHER_REGION, SAID_REGIONS),
                deltasReported: input.scored.deltasReported,
                deltasViolated: input.scored.deltasViolated,
              },
            )
          if (
            heldElsewhere.length === NO_OTHER_REGION &&
            input.scored.deltasReported !== concluded.rows.length &&
            concluded.repeated === NO_LOSS
          )
            yield* Log.warn(
              'design store wrote a run tally counting more readings than the findings rows it wrote beside it, and nothing dropped a row, so the check answered two readings the store holds as one: from runs and from findings answer different numbers for this revision',
              {
                route: input.route,
                revision: input.revision,
                region: input.region,
                deltasReported: input.scored.deltasReported,
                findingRows: concluded.rows.length,
                deltasHonoured: input.scored.deltasHonoured,
                deltasViolated: input.scored.deltasViolated,
                deltasAdvisory: input.scored.deltasAdvisory,
              },
            )
          if (concluded.repeated > 0 || regions.repeated > 0)
            yield* Log.warn(
              'design store read findings of one check that name one reading twice, and kept the first of each',
              {
                route: input.route,
                revision: input.revision,
                region: input.region,
                findingsRepeated: concluded.repeated,
                findingExamples: concluded.examples,
                unexplainedRepeated: regions.repeated,
                unexplainedExamples: regions.examples,
              },
            )
        })

      const calibration: MappingStore['calibration'] = (input) =>
        Effect.gen(function* () {
          const target = yield* findTarget(db, project, input)
          if (target === null) return []
          const revision = input.revision ?? (yield* newestRevision(db, target))
          if (revision === null) return []
          const band = bandExpression(input.bands)
          const tallies = yield* db
            .select({
              band: band.mapWith(Number),
              state: edges.state,
              pairs: countDistinct(edges.leftObject),
              ballots: countDistinct(ballots.seq),
            })
            .from(edges)
            .innerJoin(leftObjects, eq(edges.leftObject, leftObjects.id))
            .leftJoin(
              ballots,
              and(
                eq(edges.target, ballots.target),
                eq(edges.revision, ballots.revision),
                eq(edges.kind, ballots.kind),
                eq(leftObjects.key, ballots.leftKey),
              ),
            )
            .where(
              and(
                eq(edges.target, target),
                eq(edges.revision, namedRun(revision)),
                eq(edges.kind, SOLVED_KIND),
                isNotNull(edges.margin),
              ),
            )
            .groupBy(band, edges.state)
            .pipe(Effect.mapError(storeFailed))
          return foldBands(input.bands, tallies)
        })

      const vouches: MappingStore['vouches'] = (input) =>
        Effect.gen(function* vouchedFor() {
          const stored = yield* runSettledBy(db, input.revision)
          if (stored === null) return {state: 'moved', why: [sayNoRunNamesIt(input.revision)]} as const
          return reuseMachine({
            revision: input.revision,
            stored: stored.code,
            running: code,
            strategies: {stored: stored.strategies, running: chosen},
          })
        })

      const moved: MappingStore['moved'] = (input) =>
        Effect.gen(function* () {
          const comparability = yield* readComparability(db, input.from, input.to)
          const target = yield* findTarget(db, project, input)
          if (target === null) return {changes: [], comparability}
          const before = yield* factsAt(db, target, input.from)
          const after = yield* factsAt(db, target, input.to)
          return {changes: changesBetween(before, after), comparability}
        })

      return {
        read,
        write,
        recorded,
        sweepReadings: sweepRecorded,
        sweepKept,
        reclaimedRows,
        seen,
        designsFor,
        designOfRevision,
        observedRoutes,
        readFrames,
        readBands,
        openings: readOpenings,
        keep,
        edgesWhere,
        ballotsWhere,
        culledWhere,
        runsWhere,
        observationsWhere,
        assetsWhere,
        findingsWhere,
        unexplainedWhere,
        scored,
        calibration,
        vouches,
        moved,
      } satisfies MappingStore
    }),
  )
