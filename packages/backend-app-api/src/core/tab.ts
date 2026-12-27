import {Context, Effect, type Deferred, type Scope, type Stream} from 'effect'
import type {EvlogError} from 'evlog'
import type {BrowserTabHolder, BrowserTabId, SessionId} from '@conciv/types/chat-types'
import type {BrowserTab, BrowserTabActing, BrowserTabList, BrowserTabsChange} from '@conciv/protocol/schema/browser-tab'
import {aiErrors} from '@conciv/errors'

export type ActingCall = {
  readonly callId: string
  readonly tabId: BrowserTabId
  readonly sessionId: SessionId
  readonly client: string | null
}

export const TAB_ID_DESCRIPTION =
  'A tab id from browser_tabs.list. Leave it out only when the call comes from the page it acts in.'

export const TABS_LIST_DESCRIPTION =
  'List the open browser pages, each with id, url, title, visible and focused. A tool that acts on a page takes the id of that page as tabId; a call that comes from a page acts in that page when it names none.'

export type Holder = BrowserTabHolder

export type PageFacts = {
  readonly root: string
  readonly address: Effect.Effect<string | null>
  readonly unauthorized: Effect.Effect<ReadonlyArray<BrowserTab>>
}

export const Facts = Context.Service<PageFacts>('@conciv/TabFacts')

export interface Interface {
  readonly show: (
    tab: BrowserTab,
    released: Deferred.Deferred<void>,
  ) => Effect.Effect<Holder | null, never, Scope.Scope>
  readonly update: (tab: BrowserTab, holder: Holder) => Effect.Effect<void, EvlogError>
  readonly list: (tabId?: BrowserTabId) => Effect.Effect<BrowserTabList, EvlogError>
  readonly byId: (tabId: BrowserTabId) => Effect.Effect<BrowserTab, EvlogError>
  readonly act: (call: ActingCall) => Effect.Effect<void, never, Scope.Scope>
  readonly acting: (tabId: BrowserTabId) => Stream.Stream<BrowserTabActing[]>
  readonly changes: Stream.Stream<BrowserTabsChange>
}

export const Service = Context.Service<Interface>('@conciv/Tab')

export const tabForCall = Effect.fn('Tab.tabForCall')(function* (
  reading: {tabs: Interface; facts: PageFacts},
  call: {tabId: BrowserTabId | undefined; browserTabId: BrowserTabId | null},
): Effect.fn.Return<BrowserTab, EvlogError> {
  const named = call.tabId ?? call.browserTabId
  if (named === null) return yield* noTabRefusal({facts: reading.facts, open: (yield* reading.tabs.list()).tabs})
  const [tab] = (yield* reading.tabs.list(named)).tabs
  if (!tab) return yield* Effect.fail(aiErrors.TAB_NOT_OPEN({tab: named, root: reading.facts.root}))
  return tab
})

export const assertPageOpen = Effect.fn('Tab.assertPageOpen')(function* (reading: {
  tabs: Interface
  facts: PageFacts
}): Effect.fn.Return<void, EvlogError> {
  const {tabs} = yield* reading.tabs.list()
  if (tabs.length === 0) return yield* noTabRefusal({facts: reading.facts, open: tabs})
})

const noTabRefusal = Effect.fnUntraced(function* (refusing: {
  facts: PageFacts
  open: BrowserTabList['tabs']
}): Effect.fn.Return<never, EvlogError> {
  const {facts, open} = refusing
  if (open.length > 0) return yield* Effect.fail(aiErrors.TAB_NOT_NAMED({tabs: open.map((tab) => tab.id).join(', ')}))

  const [waiting] = yield* facts.unauthorized
  if (waiting !== undefined) return yield* Effect.fail(aiErrors.TAB_NOT_AUTHORIZED({href: waiting.url}))

  const address = yield* facts.address
  return yield* Effect.fail(aiErrors.NO_PAGE_OPEN({root: facts.root, address}))
})
