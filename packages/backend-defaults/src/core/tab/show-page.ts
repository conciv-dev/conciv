import {Cause, Effect, type Fiber} from 'effect'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {Log} from '@internal/log'

export type Showing = {
  readonly settled: Promise<Tab.Holder | null>
  readonly release: () => void
}

export type ShowPage = (tab: BrowserTab) => Showing

type PageRuntime = {
  readonly forkUnit: (action: string, effect: Effect.Effect<void, never, Tab.Interface>) => Fiber.Fiber<void, never>
}

export function showPageOn(runtime: PageRuntime): ShowPage {
  return (tab) => {
    const settled = Promise.withResolvers<Tab.Holder | null>()
    const showing = runtime.forkUnit(
      'tabs.show',
      Tab.Service.use((tabs) => tabs.show(tab)).pipe(
        Effect.tap((holder) => Effect.sync(() => settled.resolve(holder))),
        Effect.andThen(Effect.never),
        Effect.scoped,
        Effect.catchCause((cause: Cause.Cause<never>) =>
          Effect.sync(() => settled.resolve(null)).pipe(
            Effect.andThen(
              Cause.hasInterruptsOnly(cause)
                ? Effect.void
                : Log.error('[core] a page the engine shows failed', {cause}),
            ),
          ),
        ),
      ),
    )
    return {settled: settled.promise, release: () => showing.interruptUnsafe()}
  }
}
