import {Cause, Effect, type Fiber} from 'effect'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {Log} from '@internal/log'

export type Settled = (holder: Tab.Holder | null) => void

export type ShowPage = (tab: BrowserTab, settled: Settled) => () => void

type PageRuntime = {
  readonly forkUnit: (action: string, effect: Effect.Effect<void, never, Tab.Interface>) => Fiber.Fiber<void, never>
}

export function showPageOn(runtime: PageRuntime): ShowPage {
  return (tab, settled) => {
    const showing = runtime.forkUnit(
      'tabs.show',
      Tab.Service.use((tabs) => tabs.show(tab)).pipe(
        Effect.tap((holder) => Effect.sync(() => settled(holder))),
        Effect.andThen(Effect.never),
        Effect.scoped,
        Effect.catchCause((cause: Cause.Cause<never>) =>
          Cause.hasInterruptsOnly(cause)
            ? Effect.void
            : Effect.sync(() => settled(null)).pipe(
                Effect.andThen(Log.error('[core] a page the engine shows failed', {cause})),
              ),
        ),
      ),
    )
    return () => showing.interruptUnsafe()
  }
}
