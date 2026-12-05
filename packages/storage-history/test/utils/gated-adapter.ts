import {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {persistenceErrors} from '@conciv/errors'
import {memoryHistoryAdapter, type HistoryAdapter} from '../../src/adapter.js'

type Outcome = 'applied' | 'stale' | 'failed'

type GatedWrite = {readonly value: string; readonly answer: (outcome: Outcome) => Promise<void>}

export function gatedHistoryAdapter(saved: string) {
  const memory = memoryHistoryAdapter()
  Effect.runSync(memory.write(saved))
  const arrived: GatedWrite[] = []
  const waiting: Array<(write: GatedWrite) => void> = []
  const deliver = (write: GatedWrite) => {
    const waiter = waiting.shift()
    if (waiter === undefined) arrived.push(write)
    else waiter(write)
  }
  const answered = (value: string, outcome: Outcome): Effect.Effect<{readonly applied: boolean}, EvlogError> => {
    if (outcome === 'failed') return Effect.fail(persistenceErrors.HISTORY_NOT_STORED({widget: 'docs'}))
    if (outcome === 'stale') return Effect.succeed({applied: false})
    return memory.write(value)
  }
  const adapter: HistoryAdapter = {
    read: memory.read,
    write: (value) => {
      const settled = Promise.withResolvers<void>()
      return Effect.callback<Outcome>((resume) => {
        deliver({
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
  const nextWrite = (): Promise<GatedWrite> => {
    const ready = arrived.shift()
    if (ready !== undefined) return Promise.resolve(ready)
    return new Promise((resolve) => waiting.push(resolve))
  }
  return {adapter, nextWrite, queued: () => arrived.length, saved: () => Effect.runSync(memory.read()).value}
}
