import {describe, expect, test, vi} from 'vitest'
import {minDelay} from '../../src/promise/min-delay.js'
import {MIN_DELAY, type MinDelayTiming} from '@conciv/types/min-delay'

describe('min delay timing', () => {
  const it = test.extend<{clock: typeof vi}>({
    clock: async ({task: _task}, use) => {
      await use(vi.useFakeTimers())
      vi.useRealTimers()
    },
  })

  const timed = {ms: 300, minMs: 500}
  const cases: {timing: MinDelayTiming; takes: number; outcome: 'resolves' | 'rejects'; at: number; value: string}[] = [
    {timing: timed, takes: 100, outcome: 'resolves', at: 100, value: 'done'},
    {timing: timed, takes: 350, outcome: 'resolves', at: 800, value: 'done'},
    {timing: timed, takes: 2000, outcome: 'resolves', at: 2000, value: 'done'},
    {timing: timed, takes: 100, outcome: 'rejects', at: 100, value: 'failed'},
    {timing: timed, takes: 350, outcome: 'rejects', at: 800, value: 'failed'},
    {timing: MIN_DELAY, takes: 350, outcome: 'resolves', at: 350, value: 'done'},
  ]

  it.for(cases)(
    'work that $outcome after $takes ms with timing $timing settles at $at ms',
    async ({timing, takes, outcome, at, value}, {clock}) => {
      const work = Promise.withResolvers<string>()
      const finish = {resolves: () => work.resolve('done'), rejects: () => work.reject(new Error('failed'))}
      const started = Date.now()
      const settled = minDelay(work.promise, timing).then(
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
