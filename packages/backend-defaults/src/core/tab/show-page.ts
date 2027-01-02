import {Log} from '@internal/log/effect'
import * as Tab from '@conciv/backend-app-api/core/tab'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {Cause, Deferred, Effect, type Fiber, type Scope} from 'effect'

export type Showing = {
  readonly settled: Effect.Effect<Tab.Holder | null>
  readonly release: () => void
}

export type ShowPage = (tab: BrowserTab, notify: (holder: Tab.Holder | null) => void) => Showing

type PageRuntime = {
  readonly scope: Scope.Scope
  readonly forkUnit: (action: string, effect: Effect.Effect<void, never, Tab.Interface>) => Fiber.Fiber<void, never>
}

export function showPageOn(runtime: PageRuntime): ShowPage {
  return (tab, notify) => {
    const settled = Deferred.makeUnsafe<Tab.Holder | null>()
    const released = Deferred.makeUnsafe<void>()
    const finish = (holder: Tab.Holder | null) =>
      Effect.sync(() => {
        if (Deferred.doneUnsafe(settled, Effect.succeed(holder))) notify(holder)
      })
    const show = Tab.Service.use((tabs) => tabs.show(tab, released)).pipe(
      Effect.tap(finish),
      Effect.andThen(Deferred.await(released)),
      Effect.scoped,
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause) ? Effect.void : Log.error('The engine could not show a page.', {cause}),
      ),
      Effect.ensuring(finish(null)),
    )
    runtime.forkUnit('tabs.show', show.pipe(Effect.forkIn(runtime.scope), Effect.asVoid))
    return {settled: Deferred.await(settled), release: () => void Deferred.doneUnsafe(released, Effect.void)}
  }
}
