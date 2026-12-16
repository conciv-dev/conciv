import {Context, type Effect, type Scope, type Stream} from 'effect'
import type {EvlogError} from 'evlog'
import type {BrowserTabId, SessionId} from '@conciv/types/chat-types'
import type {BrowserTab, BrowserTabOpen, BrowserTabList, BrowserTabsChange} from '@conciv/protocol/schema/browser-tab'

export type Outcome = 'closed' | 'replaced'

const SERVING = 'the tab the call came from, else the visible tab the user focused last'

export const TAB_ID_DESCRIPTION = `A tab id from browser_tabs.list. Leave it out for ${SERVING}.`

export const TABS_LIST_DESCRIPTION = `List this session's browser tabs, each with id, url, title, visible and focused. A tool that runs in a tab takes an optional tabId; without one it runs in ${SERVING}.`

export interface Interface {
  readonly open: (input: BrowserTabOpen) => Effect.Effect<Outcome, EvlogError, Scope.Scope>
  readonly update: (input: BrowserTabOpen) => Effect.Effect<void, EvlogError>
  readonly list: (sessionId: SessionId | undefined) => Effect.Effect<BrowserTabList>
  readonly resolve: (sessionId: SessionId, tabId?: string) => Effect.Effect<BrowserTab, EvlogError>
  readonly byId: (tabId: BrowserTabId) => Effect.Effect<BrowserTab, EvlogError>
  readonly latest: () => Effect.Effect<BrowserTab, EvlogError>
  readonly sessions: () => Effect.Effect<SessionId[]>
  readonly changes: Stream.Stream<BrowserTabsChange>
}

export const Service = Context.Service<Interface>('@conciv/Tab')
