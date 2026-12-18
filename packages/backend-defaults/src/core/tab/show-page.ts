import {Effect, type Cause} from 'effect'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {Log} from '@internal/log'

export type Showing = {
  readonly holder: () => Tab.Holder | null
  readonly release: () => void
}

export type ShowPage = (tab: BrowserTab) => Showing

type PageRuntime = {
  readonly forkUnit: (action: string, effect: Effect.Effect<void, never, Tab.Interface>) => unknown
}

export function showPageOn(runtime: PageRuntime): ShowPage {
  return (tab) => {
    const held: {holder: Tab.Holder | null} = {holder: null}
    const released = Promise.withResolvers<void>()
    runtime.forkUnit(
      'tabs.show',
      Tab.Service.use((tabs) => tabs.show(tab)).pipe(
        Effect.tap((holder) => Effect.sync(() => (held.holder = holder))),
        Effect.andThen(Effect.promise(() => released.promise)),
        Effect.scoped,
        Effect.catchCause((cause: Cause.Cause<never>) => Log.error('[core] a page the engine shows failed', {cause})),
      ),
    )
    return {holder: () => held.holder, release: released.resolve}
  }
}
