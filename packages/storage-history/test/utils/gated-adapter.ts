import {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {persistenceErrors} from '@conciv/errors'
import type {WidgetHistoryWriteOutcome} from '@conciv/protocol/schema/browser-tab'
import {memoryHistoryAdapter, type HistoryAdapter} from '../../src/adapter.js'

type Outcome = 'written' | 'taken' | 'failed'

type GatedWrite = {readonly value: string; readonly answer: (outcome: Outcome) => Promise<void>}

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

export function gatedHistoryAdapter(saved: string) {
  const memory = memoryHistoryAdapter()
  Effect.runSync(memory.write(saved))
  const writes = gate<GatedWrite>()
  const reads = gate<GatedRead>()
  const open = {reads: 0}
  const answered = (value: string, outcome: Outcome): Effect.Effect<WidgetHistoryWriteOutcome, EvlogError> => {
    if (outcome === 'failed') return Effect.fail(persistenceErrors.HISTORY_NOT_STORED({widget: 'docs'}))
    if (outcome === 'taken') return Effect.succeed(outcome)
    return memory.write(value)
  }
  const adapter: HistoryAdapter = {
    read: () =>
      Effect.callback<void>((resume) => {
        open.reads += 1
        reads.deliver({answer: () => resume(Effect.void)})
      }).pipe(
        Effect.onExit(() =>
          Effect.sync(() => {
            open.reads -= 1
          }),
        ),
        Effect.flatMap(() => memory.read()),
      ),
    write: (value) => {
      const settled = Promise.withResolvers<void>()
      return Effect.callback<Outcome>((resume) => {
        writes.deliver({
          value,
          answer: (outcome) => {
            resume(Effect.succeed(outcome))
            return settled.promise
          },
        })
      }).pipe(
        Effect.flatMap((outcome) => answered(value, outcome)),
        Effect.onExit(() => Effect.sync(() => settled.resolve())),
      )
    },
  }
  return {
    adapter,
    nextRead: reads.next,
    nextWrite: writes.next,
    queued: writes.queued,
    readsOpen: () => open.reads,
    saved: () => Effect.runSync(memory.read()).value,
  }
}
