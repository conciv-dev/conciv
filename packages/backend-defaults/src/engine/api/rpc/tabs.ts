import {handlerGen} from '@orpc/effect'
import type {ContractedRouter} from '@orpc/server'
import {Effect, Stream} from 'effect'
import type {contract} from '@conciv/protocol'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {tabErrors} from '@conciv/errors'
import {callerShown, os, type EngineRpcContext} from './mount.js'
import {relayEvents} from './relay-events.js'

export function tabsRouter(): ContractedRouter<typeof contract.tabs, EngineRpcContext> {
  return {
    state: os.tabs.state.handler(
      handlerGen(function* ({input, context}) {
        const shown = callerShown(context)
        if (shown === null) return yield* Effect.fail(tabErrors.NOT_OPEN())
        const holder = yield* Effect.tryPromise({try: () => shown.holder, catch: () => tabErrors.NOT_OPEN()})
        yield* Tab.Service.use((tabs) => tabs.update(input.tab, holder))
        return {ok: true as const}
      }),
    ),
    list: os.tabs.list.handler(
      handlerGen(function* ({input}) {
        const tabId = input.tabId
        if (tabId === undefined) return yield* Tab.Service.use((tabs) => tabs.list())
        return yield* Tab.Service.use((tabs) => tabs.byId(tabId)).pipe(
          Effect.map((tab) => ({tabs: [tab], focusedTabId: tab.focused ? tab.id : null})),
          Effect.catch(() => Effect.succeed({tabs: [], focusedTabId: null})),
        )
      }),
    ),
    changes: os.tabs.changes.handler(
      handlerGen(function* ({signal}) {
        const changes = yield* Stream.toAsyncIterableEffect(
          Stream.unwrap(Tab.Service.use((tabs) => Effect.succeed(tabs.changes))),
        )
        return relayEvents(changes[Symbol.asyncIterator](), signal)
      }),
    ),
  }
}
