import {Effect} from 'effect'
import type * as Bundler from '@conciv/protocol/schema/bundler'
import {Log} from '@internal/log'

export function devServerAddress(bundler: Bundler.BundlerBridge | undefined): Effect.Effect<string | null> {
  if (bundler === undefined) return Effect.succeed(null)
  return Effect.tryPromise({try: async () => bundler.urls(), catch: (cause) => cause}).pipe(
    Effect.map((urls) => urls.local[0] ?? urls.network[0] ?? null),
    Effect.catch((cause) =>
      Log.warn('the dev server addresses could not be read, so a refusal names none', {cause}).pipe(Effect.as(null)),
    ),
  )
}
