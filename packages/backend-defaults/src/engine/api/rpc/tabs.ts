import {handlerGen} from '@orpc/effect'
import type {ContractedRouter} from '@orpc/server'
import {Effect, Stream} from 'effect'
import type {contract} from '@conciv/protocol'
import type {BrowserTabOpen} from '@conciv/protocol/schema/browser-tab'
import type {RpcContext} from '@conciv/types/rpc-types'
import * as Tab from '@conciv/backend-app-api/core/tab'
import {os, type EngineRpcContext} from './mount.js'
import {relayEvents} from './relay-events.js'

function reportedTab(input: BrowserTabOpen, context: RpcContext): BrowserTabOpen {
  if (context.socket?.openedByAgent() !== true) return input
  return {...input, tab: {...input.tab, opener: 'agent'}}
}

export function tabsRouter(): ContractedRouter<typeof contract.tabs, EngineRpcContext> {
  return {
    open: os.tabs.open.handler(
      handlerGen(function* ({input, context}) {
        return yield* Tab.Service.use((tabs) => tabs.open(reportedTab(input, context))).pipe(Effect.scoped)
      }),
    ),
    state: os.tabs.state.handler(
      handlerGen(function* ({input, context}) {
        yield* Tab.Service.use((tabs) => tabs.update(reportedTab(input, context)))
        return {ok: true as const}
      }),
    ),
    list: os.tabs.list.handler(
      handlerGen(function* ({input}) {
        return yield* Tab.Service.use((tabs) => tabs.list(input.sessionId))
      }),
    ),
    sessions: os.tabs.sessions.handler(
      handlerGen(function* () {
        return yield* Tab.Service.use((tabs) => tabs.sessions())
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
