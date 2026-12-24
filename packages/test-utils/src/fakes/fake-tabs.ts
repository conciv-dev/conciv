import {ORPCError} from '@orpc/server'
import {aiErrors, declaredText, tabErrors} from '@conciv/errors'
import type {BrowserTab, BrowserTabActing, BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import {SessionId, type BrowserTabHolder} from '@conciv/types/chat-types'
import {channel} from './fake-channel.js'
import type {FakeEngineHandlers, FakePages, FakePlacedCall, FakePlacement} from './fake-types.js'

type OpenTab = {
  readonly owner: BrowserTabHolder
  readonly tab: BrowserTab
  readonly focusedAt: number | null
}

type TabsInput = {
  readonly now: () => number
  readonly publish: (type: string, data: Record<string, unknown>) => void
  readonly root: string
}

export function createTabs(input: TabsInput) {
  const open = new Map<string, OpenTab>()
  const running = new Map<string, BrowserTabActing & {readonly tabId: string}>()
  const placed = channel<void>()
  const changes = channel<{version: number}>()
  const version = {current: 0}
  const changed = (type: string, data: Record<string, unknown>): void => {
    input.publish(type, data)
    version.current += 1
    changes.push({version: version.current})
  }
  const focusedAt = (tab: BrowserTab, previous: OpenTab | undefined) =>
    tab.focused ? input.now() : (previous?.focusedAt ?? null)
  const list = (): BrowserTabList => {
    const byLastFocused = (left: OpenTab, right: OpenTab) => (right.focusedAt ?? -1) - (left.focusedAt ?? -1)
    const ordered = [...open.values()].toReversed()
    const [last] = ordered.toSorted(byLastFocused)
    const focusedTabId = last === undefined || last.focusedAt === null ? null : last.tab.id
    const serving = ordered.toSorted(
      (left, right) => Number(right.tab.visible) - Number(left.tab.visible) || byLastFocused(left, right),
    )
    return {tabs: serving.map((entry) => ({...entry.tab, focused: entry.tab.id === focusedTabId})), focusedTabId}
  }
  const show: FakePages['show'] = (tab) => {
    const holder = {tab: tab.id}
    const previous = open.get(tab.id)
    open.delete(tab.id)
    open.set(tab.id, {owner: holder, tab, focusedAt: focusedAt(tab, previous)})
    changed('tab.opened', {tabId: tab.id, tab})
    return {
      holder,
      release: () => {
        if (open.get(tab.id)?.owner !== holder) return
        open.delete(tab.id)
        changed('tab.closed', {tabId: tab.id})
      },
    }
  }
  const acting = (tabId: string): BrowserTabActing[] => {
    const seen = new Set<string>()
    return [...running.values()].flatMap(({tabId: on, sessionId, client}) => {
      if (on !== tabId || seen.has(sessionId)) return []
      seen.add(sessionId)
      return [{sessionId, client}]
    })
  }
  const unnamed = (): FakePlacement => {
    const {tabs} = list()
    if (tabs.length > 0)
      return {error: declaredText(aiErrors.TAB_NOT_NAMED({tabs: tabs.map((tab) => tab.id).join(', ')}))}
    return {error: declaredText(aiErrors.NO_PAGE_OPEN({root: input.root, address: null}))}
  }
  const place = (call: FakePlacedCall): FakePlacement => {
    const tabId = call.tabId
    if (tabId === undefined) return unnamed()
    if (!open.has(tabId)) return {error: declaredText(tabErrors.UNKNOWN({tabId}))}
    running.set(call.callId, {tabId, sessionId: SessionId.parse(call.sessionId), client: call.client})
    placed.push()
    return {
      release: () => {
        running.delete(call.callId)
        placed.push()
      },
    }
  }
  const handlers: FakeEngineHandlers['tabs'] = {
    state: (request, call) => {
      const entry = open.get(request.tab.id)
      if (entry === undefined || entry.owner !== call.holder)
        throw new ORPCError('UNAVAILABLE', {message: 'The browser tab is not open on this engine.'})
      open.set(request.tab.id, {...entry, tab: request.tab, focusedAt: focusedAt(request.tab, entry)})
      changed('tab.updated', {tabId: request.tab.id, tab: request.tab})
      return {ok: true as const}
    },
    list: ({tabId}) => {
      if (tabId === undefined) return list()
      const named = list().tabs.find((tab) => tab.id === tabId)
      return named === undefined
        ? {tabs: [], focusedTabId: null}
        : {tabs: [named], focusedTabId: named.focused ? named.id : null}
    },
    changes: async function* (_request, call) {
      const later = changes.read(call.signal)
      yield {version: version.current}
      yield* later
    },
    acting: async function* ({tabId}, call) {
      const later = placed.read(call.signal)
      yield acting(tabId)
      for await (const _change of later) yield acting(tabId)
    },
  }
  return {handlers, show, place}
}
