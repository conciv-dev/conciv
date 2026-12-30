import {join} from 'node:path'
import {migrations} from './migrations.gen.js'
import {designErrors} from '../errors/errors.js'
import {SqliteClient} from '@effect/sql-sqlite-node'
import {carryStoredHintsForward} from './hint-shapes.js'
import {Context, Effect, FileSystem, Layer} from 'effect'
import {migrate} from 'drizzle-orm/sqlite-core/effect/session'
import {makeWithDefaults} from 'drizzle-orm/effect-sqlite-node'

const makeStoreDb = makeWithDefaults()

export type StoreDatabase = Effect.Success<typeof makeStoreDb>

export const StoreDb = Context.Service<StoreDatabase>('@conciv/plugin-design-experimental/store/StoreDb')

const SAID_CAUSES = 8

const saidBy = (cause: unknown): string | null => {
  if (typeof cause === 'string') return cause
  if (typeof cause !== 'object' || cause === null || !('message' in cause)) return null
  return typeof cause.message === 'string' ? cause.message : null
}

const heldBy = (cause: unknown): readonly unknown[] => {
  if (typeof cause !== 'object' || cause === null) return []
  const within = [
    'cause' in cause ? cause.cause : null,
    'error' in cause ? cause.error : null,
    'defect' in cause ? cause.defect : null,
  ]
  const reasons = 'reasons' in cause && Array.isArray(cause.reasons) ? cause.reasons : []
  return [...within, ...reasons].filter((one) => one !== null && one !== undefined)
}

const readChain = (cause: unknown, depth: number): readonly string[] => {
  if (depth === SAID_CAUSES) return []
  const said = saidBy(cause)
  const deeper = heldBy(cause).flatMap((one) => readChain(one, depth + 1))
  return said === null ? deeper : [said, ...deeper]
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
