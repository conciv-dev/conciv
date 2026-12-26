import {describe, expect, test, vi} from 'vitest'

import {connect} from '../../src/connect.js'
import {tryItErrors} from '../../src/errors/errors.js'

describe('the try-it plugin while no local engine answers', () => {
  const base = 'http://127.0.0.1:7357'
  const it = test.extend<{
    clock: typeof vi
    connection: {state: ReturnType<typeof connect>['state']; probes: () => number}
  }>({
    clock: async ({task: _task}, use) => {
      await use(vi.useFakeTimers())
      vi.useRealTimers()
    },
    connection: async ({clock: _clock}, use) => {
      const timings = {probeMs: 100, holdMs: 1_000, slowMs: 10_000}
      let probes = 0
      async function probe() {
        probes++
        if (probes <= 7) throw tryItErrors.PROBE_SILENT()
        return base
      }

      const {state, dispose} = connect({timings, probe})
      await use({state, probes: () => probes})
      dispose()
    },
  })

  it('waits twice as long between probes each time, up to five times the probe interval, and connects once a probe answers, though every silent probe failed at once', async ({
    clock,
    connection,
  }) => {
    const {state, probes} = connection
    const seen: number[] = []
    for (const wait of [99, 1, 199, 1, 399, 1, 499, 1, 499, 1]) {
      await clock.advanceTimersByTimeAsync(wait)
      seen.push(probes())
    }
    expect(seen).toEqual([2, 3, 3, 4, 4, 5, 5, 6, 6, 7])
    expect(state()).toMatchObject({status: 'probing'})

    await clock.advanceTimersByTimeAsync(500)
    expect(state()).toMatchObject({status: 'holding', base})
    await clock.advanceTimersByTimeAsync(1_000)
    expect(state()).toEqual({status: 'connected', base})
  })
})
