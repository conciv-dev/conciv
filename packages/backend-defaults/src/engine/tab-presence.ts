import {Cause, Effect} from 'effect'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {Log} from '@internal/log'
import type {PluginHost} from './api/rpc/mount.js'
import type {ShowPage} from './engine-login.js'

export function showPageOn(runtime: PluginHost): ShowPage {
  return (page) => {
    const released = Promise.withResolvers<void>()
    const shown: {holder: Tab.Holder | null} = {holder: null}
    runtime.forkUnit(
      'tabs.show',
      Tab.Service.use((tabs) => tabs.show(page)).pipe(
        Effect.tap((holder) => Effect.sync(() => (shown.holder = holder))),
        Effect.andThen(Effect.promise(() => released.promise)),
        Effect.scoped,
        Effect.catchCause((cause: Cause.Cause<never>) => Log.error('[core] a page the engine shows failed', {cause})),
      ),
    )
    return {holder: () => shown.holder, release: released.resolve}
  }
}
