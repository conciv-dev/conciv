import {EvlogError, type Log} from 'evlog'
import {
  createHistory,
  parseHref,
  type NavigationBlocker,
  type ParsedHistoryState,
  type RouterHistory,
} from '@tanstack/history'
import type {WidgetHistoryBatch} from '@conciv/protocol/schema/browser-tab'
import type {HistoryAdapter} from './adapter.js'
import {commandsBetween, replay, snapshotCommands} from './history-log.js'
import {
  startHistoryPersist,
  transitionHistoryPersist,
  type HistoryPersistEffect,
  type HistoryPersistEvent,
} from './history-persist-machine.js'
import {emptyStack, step, type StackEvent} from './stack.js'

export {engineHistoryAdapter, memoryHistoryAdapter, type HistoryAdapter, type HistoryTrust} from './adapter.js'

declare module '@tanstack/history' {
  interface HistoryState {
    conciv?: 'system'
  }
}

export type WebStorage = Pick<Storage, 'getItem' | 'setItem'>

export const SYSTEM_MOVE = {conciv: 'system'} as const

export type StoredHistory = {readonly history: RouterHistory; readonly ready: Promise<void>}

function watchLeaving(left: () => void): () => void {
  if (typeof document === 'undefined') return () => {}
  const hidden = () => {
    if (document.visibilityState === 'hidden') left()
  }
  document.addEventListener('visibilitychange', hidden)
  window.addEventListener('pagehide', left)
  return () => {
    document.removeEventListener('visibilitychange', hidden)
    window.removeEventListener('pagehide', left)
  }
}

function writeBatch(effect: Extract<HistoryPersistEffect, {type: 'write'}>): WidgetHistoryBatch {
  if (effect.base === undefined) return {commands: snapshotCommands(effect.stack), truncate: true}
  return {commands: commandsBetween(effect.base, effect.stack), truncate: false}
}

export function createStoredHistory(opts: {
  adapter: HistoryAdapter
  log: Pick<Log, 'warn'>
  writeDeadlineMs: number
}): StoredHistory {
  const {adapter, log, writeDeadlineMs} = opts
  const reading = new AbortController()
  const ready = Promise.withResolvers<void>()
  let stack = emptyStack()
  let blockers: Array<NavigationBlocker> = []
  let machine = startHistoryPersist().state

  async function read(): Promise<void> {
    const commands = await adapter.read(reading.signal)
    if (reading.signal.aborted) return
    dispatch(
      commands instanceof EvlogError
        ? {type: 'read-failed', error: commands}
        : {type: 'read-done', stack: replay(commands)},
    )
  }

  async function write(effect: Extract<HistoryPersistEffect, {type: 'write'}>): Promise<void> {
    const outcome = await adapter.append(writeBatch(effect), AbortSignal.timeout(writeDeadlineMs))
    dispatch(outcome instanceof EvlogError ? {type: 'write-failed', error: outcome} : {type: 'write-done', outcome})
  }

  function perform(effect: HistoryPersistEffect): void {
    if (effect.type === 'read') return void read()
    if (effect.type === 'write') return void write(effect)
    if (effect.type === 'settled') return ready.resolve()
    if (effect.type === 'log')
      return log.warn({
        message: 'the widget history did not reach the engine',
        action: 'persistence',
        cause: effect.error,
      })
    if (effect.type === 'restore') {
      stack = effect.stack
      history.notify({type: 'REPLACE'})
    }
  }

  function dispatch(event: HistoryPersistEvent): void {
    const next = transitionHistoryPersist(machine, event)
    machine = next.state
    for (const effect of next.effects) perform(effect)
  }

  const apply = (event: StackEvent, user: boolean): void => {
    stack = step(stack, event)
    dispatch({type: 'changed', stack, user})
  }

  const move = (type: 'push' | 'replace', href: string, state: ParsedHistoryState): void => {
    const {conciv, ...kept} = state
    apply({type, href, state: kept}, conciv !== 'system')
  }

  const history = createHistory({
    getLocation: () => {
      const entry = stack.entries[stack.index]
      return parseHref(entry?.href ?? '/', entry?.state)
    },
    getLength: () => stack.entries.length,
    pushState: (href, state) => move('push', href, state),
    replaceState: (href, state) => move('replace', href, state),
    back: () => apply({type: 'go', delta: -1}, true),
    forward: () => apply({type: 'go', delta: 1}, true),
    go: (delta) => apply({type: 'go', delta}, true),
    createHref: (path) => `#${path}`,
    getBlockers: () => blockers,
    setBlockers: (next) => {
      blockers = next
    },
    destroy: () => {
      reading.abort()
      dispatch({type: 'disposed'})
      for (const stop of stops) stop()
    },
  })

  const stops = [adapter.trust((trust) => dispatch({type: trust})), watchLeaving(() => dispatch({type: 'left'}))]

  return {history, ready: ready.promise}
}
