import {Context, type Deferred, type Effect, type Scope, type Stream} from 'effect'
import type {EvlogError} from 'evlog'
import type {BrowserTabHolder, BrowserTabId, SessionId} from '@conciv/types/chat-types'
import type {BrowserTab, BrowserTabActing, BrowserTabList, BrowserTabsChange} from '@conciv/protocol/schema/browser-tab'

export type ActingCall = {
  readonly callId: string
  readonly tabId: BrowserTabId
  readonly sessionId: SessionId
  readonly client: string | null
}

const SERVING = 'the tab the call came from, else the visible tab the user focused last'

export const TAB_ID_DESCRIPTION = `A tab id from browser_tabs.list. Leave it out for ${SERVING}.`

export const TABS_LIST_DESCRIPTION = `List the open browser pages, each with id, url, title, visible and focused. A tool that runs in a tab takes an optional tabId; without one it runs in ${SERVING}.`

export type Holder = BrowserTabHolder

export interface Interface {
  readonly show: (
    tab: BrowserTab,
    released: Deferred.Deferred<void>,
  ) => Effect.Effect<Holder | null, never, Scope.Scope>
  readonly update: (tab: BrowserTab, holder: Holder) => Effect.Effect<void, EvlogError>
  readonly list: () => Effect.Effect<BrowserTabList>
  readonly byId: (tabId: BrowserTabId) => Effect.Effect<BrowserTab, EvlogError>
  readonly latest: () => Effect.Effect<BrowserTab, EvlogError>
  readonly act: (call: ActingCall) => Effect.Effect<void, never, Scope.Scope>
  readonly acting: (tabId: BrowserTabId) => Stream.Stream<BrowserTabActing[]>
  readonly changes: Stream.Stream<BrowserTabsChange>
}

export const Service = Context.Service<Interface>('@conciv/Tab')
