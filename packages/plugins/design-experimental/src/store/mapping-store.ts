import {join} from 'node:path'
import {SqliteClient} from '@effect/sql-sqlite-node'
import {and, count, countDistinct, desc, eq, gte, isNotNull, lte, sql} from 'drizzle-orm'
import {makeWithDefaults} from 'drizzle-orm/effect-sqlite-node'
import {migrate} from 'drizzle-orm/sqlite-core/effect/session'
import {Log} from '@conciv/backend-plugin-api/effect'
import {Clock, Context, Effect, FileSystem, Layer} from 'effect'
import {designErrors, type DesignError} from '../errors/errors.js'
import {edgeModels} from '../model/edge.js'
import {reviveMapping, type Fingerprints, type Mapping} from '../model/mapping.js'
import type {KeyedFile} from '../model/opening.js'
import {ordered, paged, type BallotFacts, type Banded, type Change, type EdgeFacts, type Query} from '../model/row.js'
import {MappingStore, type MappingTarget} from '../services/mapping-store.js'
import {Cel, matchesRow, type CelProgram} from './cel.js'
import {migrations} from './migrations.gen.js'
import {mappingOfRows, rowsOfMapping} from './rows.js'
import {ballots, edges, openings, targets} from './store-schema.js'

const makeStoreDb = makeWithDefaults()

export type StoreDatabase = Effect.Success<typeof makeStoreDb>

export const StoreDb = Context.Service<StoreDatabase>('@conciv/plugin-design-experimental/store/StoreDb')

export const storeFailed = (cause: {readonly message: string}) => designErrors.STORE({detail: cause.message})

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

const ONE_TARGET = 1

export const storeDbLayer = (directory: string) =>
  Layer.effect(StoreDb)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      yield* fs.makeDirectory(directory, {recursive: true}).pipe(Effect.mapError(storeFailed))
      const client = yield* Layer.build(SqliteClient.layer({filename: join(directory, 'mapping.db')})).pipe(
        Effect.mapError(storeFailed),
      )
      const db = yield* makeStoreDb.pipe(Effect.provide(client))
      yield* migrate(migrations, db._.session).pipe(Effect.mapError(storeFailed))
      return db
    }),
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

export const newestRevision = (db: StoreDatabase, target: number): Effect.Effect<number | null, DesignError> =>
  db
    .select({revision: edges.revision})
    .from(edges)
    .where(eq(edges.target, target))
    .orderBy(desc(edges.revision))
    .limit(1)
    .pipe(
      Effect.map((found) => found[0]?.revision ?? null),
      Effect.mapError(storeFailed),
    )

const readFingerprints = (db: StoreDatabase, target: number): Effect.Effect<Fingerprints | null, DesignError> =>
  db
    .select({fingerprints: targets.fingerprints})
    .from(targets)
    .where(eq(targets.id, target))
    .limit(1)
    .pipe(
      Effect.map((found) => found[0]?.fingerprints ?? null),
      Effect.mapError(storeFailed),
    )

export const readRevision = (
  db: StoreDatabase,
  target: number,
  revision: number,
): Effect.Effect<Mapping, DesignError> =>
  Effect.gen(function* () {
    const edgeRows = yield* db
      .select()
      .from(edges)
      .where(and(eq(edges.target, target), eq(edges.revision, revision)))
      .orderBy(edges.seq)
      .pipe(Effect.mapError(storeFailed))
    const ballotRows = yield* db
      .select()
      .from(ballots)
      .where(and(eq(ballots.target, target), eq(ballots.revision, revision)))
      .orderBy(ballots.seq)
      .pipe(Effect.mapError(storeFailed))
    const fingerprints = yield* readFingerprints(db, target)
    const stored = yield* Effect.try({
      try: () => mappingOfRows({edges: edgeRows, ballots: ballotRows, revision, fingerprints}),
      catch: (cause) => designErrors.STORE({detail: readDetail(cause)}),
    })
    return reviveMapping(stored)
  })

const window = (
  input: Query,
  at: typeof edges.at | typeof ballots.at,
  revision: typeof edges.revision | typeof ballots.revision,
) => [
  input.since === undefined ? undefined : gte(at, input.since),
  input.until === undefined ? undefined : lte(at, input.until),
  input.revision === undefined ? undefined : eq(revision, input.revision),
]

type StoredEdge = typeof edges.$inferSelect

type StoredBallot = typeof ballots.$inferSelect

const edgeFacts = (row: StoredEdge): EdgeFacts => ({
  seq: row.seq,
  revision: row.revision,
  at: row.at,
  kind: row.kind,
  leftKey: row.leftKey,
  rightKey: row.rightKey,
  state: row.state,
  runs: row.runs,
  missing: row.missing,
  cardinality: row.cardinality,
  confidence: row.confidence,
  margin: row.margin,
  pinned: row.pinned,
  reason: row.reason,
  reasonDetail: row.reasonDetail,
  movedFrom: row.movedFrom,
  movedWhy: row.movedWhy,
})

const ballotFacts = (row: StoredBallot): BallotFacts => ({
  seq: row.seq,
  revision: row.revision,
  at: row.at,
  kind: row.kind,
  leftKey: row.leftKey,
  candidateKey: row.candidateKey,
  score: row.score,
  terms: row.terms,
  won: row.won,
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
  revision: number,
): Effect.Effect<readonly EdgeFacts[], DesignError> =>
  db
    .select()
    .from(edges)
    .where(and(eq(edges.target, target), eq(edges.revision, revision)))
    .orderBy(edges.seq)
    .pipe(
      Effect.map((rows) => rows.map(edgeFacts)),
      Effect.mapError(storeFailed),
    )

const readNode = (facts: EdgeFacts) => `${facts.kind}|${facts.leftKey}`

const edgeMark = (facts: EdgeFacts) =>
  [facts.state, facts.kind, facts.rightKey, facts.confidence, facts.margin, facts.pinned].join('|')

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

export const mappingStoreLayer = (project: string) =>
  Layer.effect(MappingStore)(
    Effect.gen(function* () {
      const db = yield* StoreDb
      const cel = yield* Cel

      const read: MappingStore['read'] = (input) =>
        Effect.gen(function* () {
          const target = yield* findTarget(db, project, input)
          if (target === null) return null
          const revision = yield* newestRevision(db, target)
          yield* Log.debug('design store read a mapping', {route: input.route, revision})
          return revision === null ? null : yield* readRevision(db, target, revision)
        })

      const designFor: MappingStore['designFor'] = (route) =>
        db
          .select({file: targets.designFile, node: targets.designNode})
          .from(targets)
          .where(and(eq(targets.project, project), eq(targets.route, route)))
          .orderBy(desc(targets.id))
          .limit(ONE_TARGET)
          .pipe(
            Effect.mapError((cause) => designErrors.STORE({detail: readDetail(cause)})),
            Effect.map(([found]) => (found === undefined ? null : {file: found.file, node: found.node})),
          )

      const write: MappingStore['write'] = (input) =>
        Effect.gen(function* () {
          const target = yield* keepTarget(db, project, input)
          const at = yield* Clock.currentTimeMillis
          const revision = input.mapping.revision
          const rows = yield* Effect.try({
            try: () => rowsOfMapping(input.mapping),
            catch: (cause) => designErrors.STORE({detail: readDetail(cause)}),
          })
          const cast = rows.flatMap((row) =>
            row.ballots.map((ballot) => ({
              target,
              revision,
              at,
              kind: row.kind,
              leftKey: row.leftKey,
              candidateKey: ballot.candidate.key,
              score: ballot.score.total,
              terms: ballot.score.terms,
              won: ballot.won,
            })),
          )
          yield* db
            .transaction((tx) =>
              Effect.gen(function* () {
                yield* tx.delete(edges).where(and(eq(edges.target, target), eq(edges.revision, revision)))
                yield* tx.delete(ballots).where(and(eq(ballots.target, target), eq(ballots.revision, revision)))
                if (rows.length > 0)
                  yield* tx
                    .insert(edges)
                    .values(rows.map(({ballots: _cast, ...row}) => ({...row, target, revision, at})))
                if (cast.length > 0) yield* tx.insert(ballots).values(cast)
                yield* tx.update(targets).set({fingerprints: input.mapping.fingerprints}).where(eq(targets.id, target))
              }),
            )
            .pipe(Effect.mapError(storeFailed))
          yield* Log.debug('design store wrote a mapping', {
            route: input.route,
            revision,
            edgeRows: rows.length,
            ballotRows: cast.length,
          })
        })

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

      const compiled = (where: string | undefined) =>
        where === undefined || where.trim() === ''
          ? Effect.succeed<CelProgram | null>(null)
          : cel.compile('where', where)

      const scope = (input: MappingTarget & Query) =>
        Effect.gen(function* () {
          const target = yield* findTarget(db, project, input)
          if (target === null) return null
          const program = yield* compiled(input.where)
          return {target, program}
        })

      const greps = (row: Readonly<Record<string, unknown>>, text: string | undefined) =>
        text === undefined || text === '' ? true : JSON.stringify(row).toLowerCase().includes(text.toLowerCase())

      const selected = <Row extends Readonly<Record<string, unknown>>>(
        rows: readonly Row[],
        program: CelProgram | null,
        input: Query,
      ) =>
        Effect.map(
          Effect.filter(
            rows.filter((row) => greps(row, input.grep)),
            (row) => matchesRow(cel, program, row),
          ),
          (kept) => paged(ordered(kept, input.sort), input.limit, input.cursor),
        )

      const edgesWhere: MappingStore['edgesWhere'] = (input) =>
        Effect.gen(function* () {
          const found = yield* scope(input)
          if (found === null) return {results: [], total: 0, next: null}
          const rows = yield* db
            .select()
            .from(edges)
            .where(and(eq(edges.target, found.target), ...window(input, edges.at, edges.revision)))
            .pipe(Effect.mapError(storeFailed))
          return yield* selected(rows.map(edgeFacts), found.program, input)
        })

      const ballotsWhere: MappingStore['ballotsWhere'] = (input) =>
        Effect.gen(function* () {
          const found = yield* scope(input)
          if (found === null) return {results: [], total: 0, next: null}
          const rows = yield* db
            .select()
            .from(ballots)
            .where(and(eq(ballots.target, found.target), ...window(input, ballots.at, ballots.revision)))
            .pipe(Effect.mapError(storeFailed))
          return yield* selected(rows.map(ballotFacts), found.program, input)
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
              pairs: countDistinct(edges.leftKey),
              ballots: count(ballots.seq),
            })
            .from(edges)
            .leftJoin(
              ballots,
              and(
                eq(edges.target, ballots.target),
                eq(edges.revision, ballots.revision),
                eq(edges.kind, ballots.kind),
                eq(edges.leftKey, ballots.leftKey),
              ),
            )
            .where(and(eq(edges.target, target), eq(edges.revision, revision), isNotNull(edges.margin)))
            .groupBy(band, edges.state)
            .pipe(Effect.mapError(storeFailed))
          return foldBands(input.bands, tallies)
        })

      const moved: MappingStore['moved'] = (input) =>
        Effect.gen(function* () {
          const target = yield* findTarget(db, project, input)
          if (target === null) return []
          const before = yield* factsAt(db, target, input.from)
          const after = yield* factsAt(db, target, input.to)
          return changesBetween(before, after)
        })

      return {
        read,
        write,
        designFor,
        openings: readOpenings,
        keep,
        edgesWhere,
        ballotsWhere,
        calibration,
        moved,
      } satisfies MappingStore
    }),
  )
