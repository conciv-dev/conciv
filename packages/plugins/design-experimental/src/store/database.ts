import {join} from 'node:path'
import {SqliteClient} from '@effect/sql-sqlite-node'
import {makeWithDefaults} from 'drizzle-orm/effect-sqlite-node'
import {migrate} from 'drizzle-orm/sqlite-core/effect/session'
import {Context, Effect, FileSystem, Layer} from 'effect'
import {designErrors} from '../errors/errors.js'
import {carryStoredHintsForward} from './hint-shapes.js'
import {migrations} from './migrations.gen.js'

const makeStoreDb = makeWithDefaults()

export type StoreDatabase = Effect.Success<typeof makeStoreDb>

export const StoreDb = Context.Service<StoreDatabase>('@conciv/plugin-design-experimental/store/StoreDb')

const SAID_CAUSES = 4

const readChain = (cause: unknown, depth: number): readonly string[] => {
  if (depth === SAID_CAUSES || !(cause instanceof Error)) return []
  return [cause.message, ...readChain(cause.cause, depth + 1)]
}

export const storeFailed = (cause: {readonly message: string}) =>
  designErrors.STORE({detail: [...new Set(readChain(cause, 0))].join(': ') || cause.message})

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
      yield* carryStoredHintsForward(db).pipe(Effect.mapError(storeFailed))
      return db
    }),
  )
