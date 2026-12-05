import {describe, expect, test, vi} from 'vitest'
import {pending} from '../../src/pending.js'

describe('pending timing', () => {
  const it = test.extend<{clock: typeof vi}>({
    clock: async ({task: _task}, use) => {
      await use(vi.useFakeTimers())
      vi.useRealTimers()
    },
  })

  const cases: {takes: number; outcome: 'resolves' | 'rejects'; at: number; value: string}[] = [
    {takes: 100, outcome: 'resolves', at: 100, value: 'done'},
    {takes: 350, outcome: 'resolves', at: 800, value: 'done'},
    {takes: 2000, outcome: 'resolves', at: 2000, value: 'done'},
    {takes: 100, outcome: 'rejects', at: 100, value: 'failed'},
    {takes: 350, outcome: 'rejects', at: 800, value: 'failed'},
  ]

  it.for(cases)(
    'work that $outcome after $takes ms settles at $at ms',
    async ({takes, outcome, at, value}, {clock}) => {
      const work = Promise.withResolvers<string>()
      const finish = {resolves: () => work.resolve('done'), rejects: () => work.reject(new Error('failed'))}
      const started = Date.now()
      const settled = pending(work.promise).then(
        (result) => ({at: Date.now() - started, value: result}),
        (error: unknown) => ({at: Date.now() - started, value: error instanceof Error ? error.message : 'unknown'}),
      )

      await clock.advanceTimersByTimeAsync(takes)
      finish[outcome]()
      await clock.runAllTimersAsync()

      expect(await settled).toEqual({at, value})
    },
  )
})
