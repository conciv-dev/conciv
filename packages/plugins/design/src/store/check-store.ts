import {join} from 'node:path'
import {SqliteClient} from '@effect/sql-sqlite-node'
import {and, asc, eq} from 'drizzle-orm'
import {makeWithDefaults} from 'drizzle-orm/effect-sqlite-node'
import {migrate} from 'drizzle-orm/sqlite-core/effect/session'
import {Context, Effect, FileSystem, Layer} from 'effect'
import type {EvlogError} from 'evlog'
import {designErrors} from '../errors/errors.js'
import type {LogMachine} from './log-machine.js'
import {migrations} from './migrations.gen.js'
import {checkLog} from './store-schema.js'

export type StoredRecord = {
  readonly seq: number
  readonly source: string
  readonly session: string
  readonly frames: string
  readonly round: number
  readonly at: number
  readonly fields: Readonly<Record<string, LogMachine.Field>>
  readonly imageMismatch: Readonly<Record<string, number>> | null
}

export interface CheckStoreShape {
  readonly write: (input: {
    readonly session: string
    readonly frames: string
    readonly at: number
    readonly records: readonly LogMachine.LogRecord[]
  }) => Effect.Effect<void, EvlogError>
  readonly read: (source: string, session: string | null) => Effect.Effect<readonly StoredRecord[], EvlogError>
}

export const CheckStore = Context.Service<CheckStoreShape>('@conciv/plugin-design/CheckStore')

const makeStoreDb = makeWithDefaults()

export function storeFailed(cause: {readonly message: string}) {
  return designErrors.STORE({detail: cause.message})
}

export type StoreDatabase = Effect.Success<typeof makeStoreDb>

export const StoreDb = Context.Service<StoreDatabase>('@conciv/plugin-design/StoreDb')

export const storeDbLayer = (directory: string) =>
  Layer.effect(StoreDb)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      yield* fs.makeDirectory(directory, {recursive: true}).pipe(Effect.mapError(storeFailed))
      const client = yield* Layer.build(SqliteClient.layer({filename: join(directory, 'design.db')})).pipe(
        Effect.mapError(storeFailed),
      )
      const db = yield* makeStoreDb.pipe(Effect.provide(client))
      yield* migrate(migrations, db._.session).pipe(Effect.mapError(storeFailed))
      return db
    }),
  )

export const checkStoreLayer = Layer.effect(CheckStore)(
  Effect.gen(function* () {
    const db = yield* StoreDb

    const write: CheckStoreShape['write'] = (input) =>
      input.records.length === 0
        ? Effect.void
        : db
            .insert(checkLog)
            .values(
              input.records.map((record) => ({
                source: record.source,
                session: input.session,
                frames: input.frames,
                round: record.round,
                at: input.at,
                fields: record.fields,
                imageMismatch: record.imageMismatch ?? null,
              })),
            )
            .pipe(Effect.asVoid, Effect.mapError(storeFailed))

    const read: CheckStoreShape['read'] = (source, session) =>
      db
        .select()
        .from(checkLog)
        .where(
          session === null
            ? eq(checkLog.source, source)
            : and(eq(checkLog.source, source), eq(checkLog.session, session)),
        )
        .orderBy(asc(checkLog.seq))
        .pipe(Effect.mapError(storeFailed))

    return {write, read} satisfies CheckStoreShape
  }),
)
