import type {EvlogError} from 'evlog'
import {persistenceErrors} from '@conciv/errors'
import type {HistoryCommand, WidgetHistoryAppendOutcome, WidgetHistoryBatch} from '@conciv/protocol/schema/browser-tab'
import type {HistoryAdapter, HistoryTrust} from '../../src/adapter.js'
import {replay} from '../../src/history-log.js'
import type {Stack} from '../../src/stack.js'
import {listeners} from './listeners.js'

type Outcome = 'written' | 'taken' | 'failed'

type GatedWrite = {readonly landing: Stack | undefined; readonly answer: (outcome: Outcome) => Promise<void>}

type GatedRead = {readonly answer: () => void}

function gate<T>() {
  const arrived: T[] = []
  const waiting: Array<(item: T) => void> = []
  return {
    deliver: (item: T) => {
      const waiter = waiting.shift()
      if (waiter === undefined) arrived.push(item)
      else waiter(item)
    },
    next: (): Promise<T> => {
      const ready = arrived.shift()
      if (ready !== undefined) return Promise.resolve(ready)
      return new Promise((resolve) => waiting.push(resolve))
    },
    queued: () => arrived.length,
  }
}

export function gatedHistoryAdapter(seeded: readonly HistoryCommand[]) {
  const held: {commands: readonly HistoryCommand[]} = {commands: [...seeded]}
  const trust = listeners<HistoryTrust>()
  const writes = gate<GatedWrite>()
  const reads = gate<GatedRead>()
  const open = {reads: 0, writes: 0}
  const adapter: HistoryAdapter = {
    read: (signal) =>
      new Promise<readonly HistoryCommand[] | EvlogError>((resolve) => {
        open.reads += 1
        const close = () => {
          open.reads -= 1
          resolve(persistenceErrors.HISTORY_NOT_READ({widget: 'docs'}))
        }
        signal.addEventListener('abort', close, {once: true})
        reads.deliver({
          answer: () => {
            if (signal.aborted) return
            signal.removeEventListener('abort', close)
            open.reads -= 1
            resolve(held.commands)
          },
        })
      }),
    append: ({commands, truncate}: WidgetHistoryBatch, signal: AbortSignal) =>
      new Promise<WidgetHistoryAppendOutcome | EvlogError>((resolve) => {
        const landing = truncate ? commands : [...held.commands, ...commands]
        open.writes += 1
        const timedOut = () => {
          open.writes -= 1
          resolve(persistenceErrors.HISTORY_NOT_STORED({widget: 'docs'}))
        }
        signal.addEventListener('abort', timedOut, {once: true})
        writes.deliver({
          landing: replay(landing),
          answer: async (outcome) => {
            signal.removeEventListener('abort', timedOut)
            open.writes -= 1
            if (outcome === 'failed') resolve(persistenceErrors.HISTORY_NOT_STORED({widget: 'docs'}))
            else if (outcome === 'taken') resolve('taken')
            else {
              held.commands = landing
              resolve('written')
            }
            await Promise.resolve()
          },
        })
      }),
    trust: trust.watch,
  }
  return {
    adapter,
    trust,
    nextRead: reads.next,
    nextWrite: writes.next,
    queued: writes.queued,
    readsOpen: () => open.reads,
    writesOpen: () => open.writes,
    saved: () => replay(held.commands),
  }
}
