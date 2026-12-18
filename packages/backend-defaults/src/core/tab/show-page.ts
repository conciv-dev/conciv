import {Effect, type Cause} from 'effect'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {Log} from '@internal/log'

export type Showing = {
  readonly held: Promise<Tab.Holder>
  readonly release: () => void
}

export type ShowPage = (tab: BrowserTab) => Showing

type PageRuntime = {
  readonly forkUnit: (action: string, effect: Effect.Effect<void, never, Tab.Interface>) => unknown
}

export function showPageOn(runtime: PageRuntime): ShowPage {
  return (tab) => {
    const held = Promise.withResolvers<Tab.Holder>()
    const released = Promise.withResolvers<void>()
    held.promise.catch(() => undefined)
    runtime.forkUnit(
      'tabs.show',
      Tab.Service.use((tabs) => tabs.show(tab)).pipe(
        Effect.tap((holder) => Effect.sync(() => held.resolve(holder))),
        Effect.andThen(Effect.promise(() => released.promise)),
        Effect.scoped,
        Effect.catchCause((cause: Cause.Cause<never>) =>
          Effect.sync(() => held.reject(cause)).pipe(
            Effect.andThen(Log.error('[core] a page the engine shows failed', {cause})),
          ),
        ),
      ),
    )
    return {held: held.promise, release: released.resolve}
  }
}
