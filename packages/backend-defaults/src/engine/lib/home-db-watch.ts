import {Effect, Stream, Scope} from 'effect'
import {isEqual} from 'es-toolkit'
import {z} from 'zod'
import {openExistingHome, type HomeDb} from '@conciv/home'
import {engineErrors, causeFrom} from '@conciv/errors'

const HOME_DB_POLL_MS = 1000
const DataVersionSchema = z.object({data_version: z.number()})

export function homeDbReads<A, E>(folder: string, read: Effect.Effect<A, E>) {
  return Stream.unwrap(
    Effect.gen(function* () {
      const scope = yield* Effect.scope
      let db: HomeDb | null = null
      const poll = Effect.fn('core.home.version')(function* () {
        db ??= yield* openExistingHome(folder).pipe(Effect.provideService(Scope.Scope, scope))
        const current = db
        if (!current) return null
        return yield* Effect.try({
          try: () => DataVersionSchema.parse(current.$client.prepare('PRAGMA data_version').get()).data_version,
          catch: (cause) => engineErrors.HOME_REGISTRY_FAILED(causeFrom(cause)),
        })
      })
      return Stream.tick(HOME_DB_POLL_MS).pipe(
        Stream.mapEffect(poll),
        Stream.changes,
        Stream.mapEffect(() => read),
        Stream.changesWith((a, b) => isEqual(a, b)),
      )
    }),
  )
}
