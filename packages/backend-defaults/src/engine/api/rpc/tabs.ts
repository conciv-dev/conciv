import {Effect, Stream} from 'effect'
import {handlerGen} from '@orpc/effect'
import {tabErrors} from '@conciv/errors'
import {relayEvents} from './relay-events.js'
import type {contract} from '@conciv/protocol'
import type {ContractedRouter} from '@orpc/server'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {callerHolder, type EngineRpcContext, os} from './mount.js'

export function tabsRouter(): ContractedRouter<typeof contract.tabs, EngineRpcContext> {
  return {
    state: os.tabs.state.handler(
      handlerGen(function* ({input, context}) {
        const holder = yield* callerHolder(context)
        if (holder === null) return yield* Effect.fail(tabErrors.NOT_OPEN())
        yield* Tab.Service.use((tabs) => tabs.update(input.tab, holder))
        return {ok: true as const}
      }),
    ),
    list: os.tabs.list.handler(
      handlerGen(function* ({input}) {
        return yield* Tab.Service.use((tabs) => tabs.list(input.tabId))
      }),
    ),
    changes: os.tabs.changes.handler(
      handlerGen(function* ({signal}) {
        return yield* relayEvents(Stream.unwrap(Tab.Service.use((tabs) => Effect.succeed(tabs.changes))), signal)
      }),
    ),
    acting: os.tabs.acting.handler(
      handlerGen(function* ({input, signal}) {
        const tabs = yield* Tab.Service
        return yield* relayEvents(tabs.acting(input.tabId), signal)
      }),
    ),
  }
}
