import {describe, expect, test, vi} from 'vitest'
import {connect} from '../../src/connect.js'
import {tryItErrors} from '../../src/errors/errors.js'

describe('the try-it plugin while no local engine answers', () => {
  const it = test.extend<{clock: typeof vi; signal: AbortSignal}>({
    clock: async ({task: _task}, use) => {
      await use(vi.useFakeTimers())
      vi.useRealTimers()
    },
    signal: async ({task: _task}, use) => {
      const scope = new AbortController()
      await use(scope.signal)
      scope.abort()
    },
  })

  it('waits twice as long between probes each time, up to five times the probe interval, and connects once a probe answers, though every silent probe failed at once', async ({
    clock,
    signal,
  }) => {
    const base = 'http://127.0.0.1:7357'
    const probes = {count: 0}
    const probe = async () => {
      probes.count += 1
      if (probes.count > 7) return base
      throw tryItErrors.PROBE_SILENT()
    }
    const {state} = connect({timings: {probeMs: 100, holdMs: 1_000, slowMs: 10_000}, probe, signal})
    const seen: number[] = []
    for (const wait of [99, 1, 199, 1, 399, 1, 499, 1, 499, 1]) {
      await clock.advanceTimersByTimeAsync(wait)
      seen.push(probes.count)
    }
    expect(seen).toEqual([2, 3, 3, 4, 4, 5, 5, 6, 6, 7])
    expect(state()).toMatchObject({status: 'probing'})

    await clock.advanceTimersByTimeAsync(500)
    expect(state()).toMatchObject({status: 'holding', base})
    await clock.advanceTimersByTimeAsync(1_000)
    expect(state()).toEqual({status: 'connected', base})
  })
})
