import {Effect} from 'effect'
import {Log} from '@internal/log/effect'
import {drizzle} from 'drizzle-orm/node-sqlite'
import {catalogError, causeFrom, engineErrors} from '@conciv/errors'
import {openDatabase, takeMigrationLock} from '../migration-lock.js'

const failed = (cause: unknown) => catalogError(cause) ?? engineErrors.HOME_REGISTRY_FAILED(causeFrom(cause))

export const openMigratedDb = Effect.fn('core.home.openMigratedDb')(function* (options: {
  file: string
  lock: string
  migrate: (db: ReturnType<typeof drizzle>) => void
}) {
  const client = yield* Effect.try({try: () => openDatabase(options.file), catch: failed})
  return yield* Effect.acquireUseRelease(
    Effect.try({try: () => takeMigrationLock(options.lock), catch: failed}),
    () =>
      Effect.try({
        try: () => {
          const db = drizzle({client})
          client.exec('PRAGMA journal_mode = WAL')
          options.migrate(db)
          return db
        },
        catch: failed,
      }),
    (lock) => Effect.sync(() => lock.close()),
  ).pipe(
    Effect.onError(() =>
      Effect.try({try: () => client.close(), catch: failed}).pipe(
        Effect.catch((cause) => Log.error('The home database could not close after a failed migration.', {cause})),
      ),
    ),
  )
}, Effect.uninterruptible)
