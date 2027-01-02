import {Effect} from 'effect'
import {Log} from '@internal/log/effect'
import type * as Bundler from '@conciv/protocol/schema/bundler'
import {readBundler} from '@conciv/backend-app-api/core/plugin/host'

export function devServerAddress(bundler: Bundler.BundlerBridge | undefined): Effect.Effect<string | null> {
  if (bundler === undefined) return Effect.succeed(null)
  return readBundler(bundler, 'Unable to read the dev server addresses', (current) => current.urls()).pipe(
    Effect.map((urls) => urls.local[0] ?? urls.network[0] ?? null),
    Effect.catch((cause) =>
      Log.warn('the dev server addresses could not be read, so a refusal names none', {cause}).pipe(Effect.as(null)),
    ),
  )
}
