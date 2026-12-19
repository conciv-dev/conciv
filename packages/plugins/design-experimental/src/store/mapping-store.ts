import {join} from 'node:path'
import {SqliteClient} from '@effect/sql-sqlite-node'
import {and, desc, eq} from 'drizzle-orm'
import {makeWithDefaults} from 'drizzle-orm/effect-sqlite-node'
import {migrate} from 'drizzle-orm/sqlite-core/effect/session'
import {Clock, Context, Effect, FileSystem, Layer} from 'effect'
import {designErrors, type DesignError} from '../errors/errors.js'
import {reviveMapping, type Mapping} from '../model/mapping.js'
import type {KeyedFile} from '../model/opening.js'
import {MappingStore, type MappingTarget} from '../services/mapping-store.js'
import {migrations} from './migrations.gen.js'
import {mappingOfRows, rowsOfMapping} from './rows.js'
import {ballots, edges, openings, targets} from './store-schema.js'

const makeStoreDb = makeWithDefaults()

export type StoreDatabase = Effect.Success<typeof makeStoreDb>

export const StoreDb = Context.Service<StoreDatabase>('@conciv/plugin-design-experimental/store/StoreDb')

export const storeFailed = (cause: {readonly message: string}) => designErrors.STORE({detail: cause.message})

const readDetail = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))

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
    const stored = yield* Effect.try({
      try: () => mappingOfRows({edges: edgeRows, ballots: ballotRows, revision}),
      catch: (cause) => designErrors.STORE({detail: readDetail(cause)}),
    })
    return reviveMapping(stored)
  })

export const mappingStoreLayer = (project: string) =>
  Layer.effect(MappingStore)(
    Effect.gen(function* () {
      const db = yield* StoreDb

      const read: MappingStore['read'] = (input) =>
        Effect.gen(function* () {
          const target = yield* findTarget(db, project, input)
          if (target === null) return null
          const revision = yield* newestRevision(db, target)
          return revision === null ? null : yield* readRevision(db, target, revision)
        })

      const write: MappingStore['write'] = (input) =>
        Effect.gen(function* () {
          const target = yield* keepTarget(db, project, input)
          const at = yield* Clock.currentTimeMillis
          const revision = input.mapping.revision
          const rows = yield* Effect.try({
            try: () => rowsOfMapping(input.mapping),
            catch: (cause) => designErrors.STORE({detail: readDetail(cause)}),
          })
          yield* db
            .delete(edges)
            .where(and(eq(edges.target, target), eq(edges.revision, revision)))
            .pipe(Effect.mapError(storeFailed))
          yield* db
            .delete(ballots)
            .where(and(eq(ballots.target, target), eq(ballots.revision, revision)))
            .pipe(Effect.mapError(storeFailed))
          if (rows.length > 0)
            yield* db
              .insert(edges)
              .values(rows.map(({ballots: _cast, ...row}) => ({...row, target, revision, at})))
              .pipe(Effect.mapError(storeFailed))
          const cast = rows.flatMap((row) =>
            row.ballots.map((ballot) => ({
              target,
              revision,
              at,
              nodeModel: row.nodeModel,
              nodeKey: row.nodeKey,
              candidateModel: ballot.candidate.model,
              candidateKey: ballot.candidate.key,
              total: ballot.score.total,
              terms: ballot.score.terms,
              won: ballot.won,
            })),
          )
          if (cast.length > 0) yield* db.insert(ballots).values(cast).pipe(Effect.mapError(storeFailed))
        })

      const readOpenings: MappingStore['openings'] = (file) =>
        db
          .select()
          .from(openings)
          .where(eq(openings.file, file))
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
            .values({file: input.file, keys: input.keyed.openings, at})
            .onConflictDoUpdate({target: openings.file, set: {keys: input.keyed.openings, at}})
            .pipe(Effect.asVoid, Effect.mapError(storeFailed)),
        )

      return {read, write, openings: readOpenings, keep} satisfies MappingStore
    }),
  )
