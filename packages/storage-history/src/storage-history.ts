import {
  createHistory,
  parseHref,
  type NavigationBlocker,
  type ParsedHistoryState,
  type RouterHistory,
} from '@tanstack/history'
import type {HistoryChange} from './history-persist.js'
import {emptyStack, step, type Stack, type StackEvent} from './stack.js'

export {engineHistoryAdapter, memoryHistoryAdapter, type HistoryAdapter} from './adapter.js'
export {persistHistory, type HistoryChange} from './history-persist.js'
export {replay} from './history-log.js'

declare module '@tanstack/history' {
  interface HistoryState {
    conciv?: 'system'
  }
}

export type WebStorage = Pick<Storage, 'getItem' | 'setItem'>

export const SYSTEM_MOVE = {conciv: 'system'} as const

export type StoredHistory = {
  readonly history: RouterHistory
  readonly changes: (listener: (change: HistoryChange) => void) => () => void
  readonly restore: (stack: Stack) => void
  readonly reset: () => void
  readonly settled: Promise<void>
  readonly settle: () => void
}

export function createStoredHistory(): StoredHistory {
  const current = {stack: emptyStack(), blockers: Array.of<NavigationBlocker>()}
  const listeners = new Set<(change: HistoryChange) => void>()
  const settled = Promise.withResolvers<void>()
  const apply = (event: StackEvent, user: boolean): void => {
    current.stack = step(current.stack, event)
    for (const listener of listeners) listener({stack: current.stack, user})
  }
  const move = (type: 'push' | 'replace', href: string, state: ParsedHistoryState): void => {
    const {conciv, ...kept} = state
    apply({type, href, state: kept}, conciv !== 'system')
  }
  const history = createHistory({
    getLocation: () => {
      const entry = current.stack.entries[current.stack.index]
      return parseHref(entry?.href ?? '/', entry?.state)
    },
    getLength: () => current.stack.entries.length,
    pushState: (href, state) => move('push', href, state),
    replaceState: (href, state) => move('replace', href, state),
    back: () => apply({type: 'go', delta: -1}, true),
    forward: () => apply({type: 'go', delta: 1}, true),
    go: (delta) => apply({type: 'go', delta}, true),
    createHref: (path) => `#${path}`,
    getBlockers: () => current.blockers,
    setBlockers: (next) => {
      current.blockers = next
    },
    destroy: () => listeners.clear(),
  })
  const restore = (stack: Stack): void => {
    current.stack = stack
    history.notify({type: 'REPLACE'})
  }
  return {
    history,
    changes: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    restore,
    reset: () => restore(emptyStack()),
    settled: settled.promise,
    settle: () => settled.resolve(),
  }
}
