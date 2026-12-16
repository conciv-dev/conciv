import {ORPCError} from '@orpc/server'
import type {BrowserTab, BrowserTabList, BrowserTabOpen} from '@conciv/protocol/schema/browser-tab'
import {aborted, channel} from './fake-channel.js'
import type {FakeEngineHandlers} from './fake-types.js'

type OpenTab = {
  readonly sessionIds: readonly string[]
  readonly connectionId: string
  readonly tab: BrowserTab
  readonly focusedAt: number | null
  readonly ended: PromiseWithResolvers<'closed' | 'replaced'>
}

type TabsInput = {
  readonly deleted: (sessionId: string) => boolean
  readonly now: () => number
  readonly publish: (type: string, data: Record<string, unknown>) => void
}

export function createTabs(input: TabsInput) {
  const open = new Map<string, OpenTab>()
  const changes = channel<{version: number}>()
  const version = {current: 0}
  const changed = (type: string, data: Record<string, unknown>): void => {
    input.publish(type, data)
    version.current += 1
    changes.push({version: version.current})
  }
  const focusedAt = (tab: BrowserTab, previous: OpenTab | undefined) =>
    tab.focused ? input.now() : (previous?.focusedAt ?? null)
  const owns = (entry: OpenTab | undefined, request: BrowserTabOpen) =>
    entry !== undefined && entry.connectionId === request.connectionId
  const holds = (entry: OpenTab, sessionId: string | undefined) =>
    sessionId === undefined ? entry.sessionIds.length === 0 : entry.sessionIds.includes(sessionId)
  const list = (sessionId: string | undefined): BrowserTabList => {
    const byLastFocused = (left: OpenTab, right: OpenTab) => (right.focusedAt ?? -1) - (left.focusedAt ?? -1)
    const ordered = [...open.values()].filter((entry) => holds(entry, sessionId)).toReversed()
    const [last] = ordered.toSorted(byLastFocused)
    const focusedTabId = last === undefined || last.focusedAt === null ? null : last.tab.id
    const serving = ordered.toSorted(
      (left, right) => Number(right.tab.visible) - Number(left.tab.visible) || byLastFocused(left, right),
    )
    return {tabs: serving.map((entry) => ({...entry.tab, focused: entry.tab.id === focusedTabId})), focusedTabId}
  }
  const handlers: FakeEngineHandlers['tabs'] = {
    open: async (request, call) => {
      if (request.sessionIds.some(input.deleted)) throw new ORPCError('NOT_FOUND', {message: 'session not found'})
      const previous = open.get(request.tab.id)
      const entry: OpenTab = {
        sessionIds: request.sessionIds,
        connectionId: request.connectionId,
        tab: request.tab,
        focusedAt: focusedAt(request.tab, previous),
        ended: Promise.withResolvers(),
      }
      open.delete(request.tab.id)
      open.set(request.tab.id, entry)
      changed('tab.opened', {
        sessionIDs: request.sessionIds,
        tabId: request.tab.id,
        connectionId: request.connectionId,
        tab: request.tab,
      })
      previous?.ended.resolve('replaced')
      const closed = call.signal === undefined ? new Promise<never>(() => undefined) : aborted(call.signal)
      const outcome = await Promise.race([entry.ended.promise, closed.then(() => 'closed' as const)])
      if (open.get(request.tab.id) === entry) {
        open.delete(request.tab.id)
        changed('tab.closed', {tabId: request.tab.id, connectionId: request.connectionId})
      }
      return outcome
    },
    state: (request) => {
      const entry = open.get(request.tab.id)
      if (entry === undefined || !owns(entry, request))
        throw new ORPCError('UNAVAILABLE', {message: 'The browser tab is not open on this engine.'})
      if (request.sessionIds.some(input.deleted)) throw new ORPCError('NOT_FOUND', {message: 'session not found'})
      open.set(request.tab.id, {
        ...entry,
        sessionIds: request.sessionIds,
        tab: request.tab,
        focusedAt: focusedAt(request.tab, entry),
      })
      changed('tab.updated', {sessionIDs: request.sessionIds, tabId: request.tab.id, tab: request.tab})
      return {ok: true as const}
    },
    list: ({sessionId}) => list(sessionId),
    sessions: () => [...new Set([...open.values()].flatMap((entry) => entry.sessionIds))],
    changes: async function* (_request, call) {
      const later = changes.read(call.signal)
      yield {version: version.current}
      yield* later
    },
  }
  const forget = (sessionId: string): void =>
    [...open].forEach(([tabId, entry]) => {
      if (!entry.sessionIds.includes(sessionId)) return
      const sessionIds = entry.sessionIds.filter((held) => held !== sessionId)
      open.set(tabId, {...entry, sessionIds})
      changed('tab.updated', {sessionIDs: sessionIds, tabId, tab: entry.tab})
    })
  return {handlers, forget}
}
