import {createHistory, parseHref, type NavigationBlocker, type RouterHistory} from '@tanstack/history'
import type {EvlogError} from 'evlog'
import {causeFrom, persistenceErrors} from '@conciv/errors'
import {decodeStack, encodeStack} from './codec.js'
import {emptyStack, step, type Stack, type StackEvent} from './stack.js'

export {engineHistoryAdapter, memoryHistoryAdapter, type HistoryAdapter} from './adapter.js'
export {persistHistory, type HistoryChange} from './history-persist.js'

export type WebStorage = Pick<Storage, 'getItem' | 'setItem'>

type WebStorageHistoryOptions = {
  readonly storage: WebStorage
  readonly key: string
  readonly onError: (error: EvlogError) => void
}

function readStack(opts: WebStorageHistoryOptions): Stack {
  const raw = readRaw(opts)
  if (!raw.ok) return emptyStack()
  const decoded = decodeStack(raw.value)
  if (decoded.ok) return decoded.stack
  opts.onError(persistenceErrors.NOT_READ({key: opts.key, ...causeFrom(decoded.cause)}))
  return emptyStack()
}

function readRaw(
  opts: WebStorageHistoryOptions,
): {readonly ok: true; readonly value: string | null} | {readonly ok: false} {
  try {
    return {ok: true, value: opts.storage.getItem(opts.key)}
  } catch (cause) {
    opts.onError(persistenceErrors.NOT_READ({key: opts.key, ...causeFrom(cause)}))
    return {ok: false}
  }
}

function save(opts: WebStorageHistoryOptions, stack: Stack): void {
  try {
    opts.storage.setItem(opts.key, encodeStack(stack))
  } catch (cause) {
    opts.onError(persistenceErrors.NOT_STORED({key: opts.key, ...causeFrom(cause)}))
  }
}

export function createWebStorageHistory(opts: WebStorageHistoryOptions): RouterHistory {
  const current = {stack: readStack(opts), blockers: Array.of<NavigationBlocker>()}
  const apply = (event: StackEvent): void => {
    current.stack = step(current.stack, event)
    save(opts, current.stack)
  }
  return createHistory({
    getLocation: () => {
      const entry = current.stack.entries[current.stack.index]
      return parseHref(entry?.href ?? '/', entry?.state)
    },
    getLength: () => current.stack.entries.length,
    pushState: (href, state) => apply({type: 'push', href, state}),
    replaceState: (href, state) => apply({type: 'replace', href, state}),
    back: () => apply({type: 'go', delta: -1}),
    forward: () => apply({type: 'go', delta: 1}),
    go: (delta) => apply({type: 'go', delta}),
    createHref: (path) => path,
    getBlockers: () => current.blockers,
    setBlockers: (next) => {
      current.blockers = next
    },
  })
}
