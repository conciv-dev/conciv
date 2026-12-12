import {persistenceErrors} from '@conciv/errors'
import type {HistoryCommand, WidgetHistoryAppendOutcome, WidgetHistoryBatch} from '@conciv/protocol/schema/browser-tab'
import type {HistoryAdapter} from '../../src/adapter.js'
import {replay} from '../../src/history-log.js'
import type {Stack} from '../../src/stack.js'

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
  const stored: {commands: readonly HistoryCommand[]} = {commands: [...seeded]}
  const landing = ({commands, truncate}: WidgetHistoryBatch) =>
    replay(truncate ? commands : [...stored.commands, ...commands])
  const writes = gate<GatedWrite>()
  const reads = gate<GatedRead>()
  const open = {reads: 0}
  const answered = (batch: WidgetHistoryBatch, outcome: Outcome): WidgetHistoryAppendOutcome => {
    if (outcome === 'failed') throw persistenceErrors.HISTORY_NOT_STORED({widget: 'docs'})
    if (outcome === 'taken') return outcome
    stored.commands = batch.truncate ? batch.commands : [...stored.commands, ...batch.commands]
    return 'written'
  }
  const adapter: HistoryAdapter = {
    read: (signal) =>
      new Promise((resolve, reject) => {
        open.reads += 1
        const aborted = () => {
          open.reads -= 1
          reject(signal.reason)
        }
        signal.addEventListener('abort', aborted, {once: true})
        reads.deliver({
          answer: () => {
            if (signal.aborted) return
            signal.removeEventListener('abort', aborted)
            open.reads -= 1
            resolve(stored.commands)
          },
        })
      }),
    append: (batch) => {
      const settled = Promise.withResolvers<void>()
      const result = new Promise<Outcome>((resolve) =>
        writes.deliver({
          landing: landing(batch),
          answer: (outcome) => {
            resolve(outcome)
            return settled.promise
          },
        }),
      ).then((outcome) => answered(batch, outcome))
      void result.then(
        () => settled.resolve(),
        () => settled.resolve(),
      )
      return result
    },
  }
  return {
    adapter,
    nextRead: reads.next,
    nextWrite: writes.next,
    queued: writes.queued,
    readsOpen: () => open.reads,
    saved: () => replay(stored.commands),
  }
}
