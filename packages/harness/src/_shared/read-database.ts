import {Effect, FileSystem} from 'effect'
import type {SqlError} from 'effect/sql/SqlError'
import {SqliteClient} from '@effect/sql-sqlite-node'
import {causeFrom, harnessErrors} from '@conciv/errors'

export function withDatabase<T>(
  path: string,
  absent: T,
  run: (db: SqliteClient.SqliteClient) => Effect.Effect<T, SqlError>,
) {
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    if (!(yield* fs.exists(path))) return absent
    return yield* Effect.flatMap(SqliteClient.SqliteClient, run).pipe(
      Effect.provide(SqliteClient.layer({filename: path, readonly: true, disableWAL: true, busyTimeout: 5000})),
    )
  }).pipe(Effect.mapError((cause) => harnessErrors.HISTORY_DATABASE_FAILED({path, ...causeFrom(cause)})))
}
