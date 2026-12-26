import {createRoot, type Accessor} from 'solid-js'
import {describe, expect, test, vi} from 'vitest'
import {log} from 'evlog'
import {QueryClient} from '@conciv/client'
import {connect} from '../../src/connect.js'
import type {TryItConnectMachine} from '../../src/connect-machine.js'
import {tryItErrors} from '../../src/errors/errors.js'

describe('the try-it plugin while no local engine answers', () => {
  const base = 'http://127.0.0.1:7357'
  const silentProbes = 7
  const timings = {probeMs: 100, holdMs: 1_000, slowMs: 10_000}

  type Probed = {
    readonly state: Accessor<TryItConnectMachine.ConnectState>
    readonly probes: () => number
    readonly dispose: () => void
  }

  const it = test.extend<{clock: typeof vi; probed: Probed}>({
    clock: async ({task: _task}, use) => {
      await use(vi.useFakeTimers())
      vi.useRealTimers()
    },
    probed: async ({clock: _clock}, use) => {
      const queryClient = new QueryClient()
      let probes = 0
      const probe = () => {
        probes += 1
        return probes > silentProbes ? Promise.resolve(base) : Promise.reject(tryItErrors.PROBE_SILENT())
      }
      const started = createRoot((dispose) => ({
        connection: connect({timings, probe, queryClient, log}),
        dispose,
      }))

      await use({state: started.connection.state, probes: () => probes, dispose: started.dispose})
      started.dispose()
      queryClient.clear()
    },
  })

  it('waits twice as long between probes each time, up to five times the probe interval, and connects once a probe answers, though every silent probe failed at once', async ({
    clock,
    probed,
  }) => {
    const seen: number[] = []
    for (const wait of [99, 1, 199, 1, 399, 1, 499, 1, 499, 1]) {
      await clock.advanceTimersByTimeAsync(wait)
      seen.push(probed.probes())
    }
    expect(seen).toEqual([2, 3, 3, 4, 4, 5, 5, 6, 6, 7])
    expect(probed.state()).toMatchObject({status: 'probing'})

    await clock.advanceTimersByTimeAsync(500)
    expect(probed.state()).toMatchObject({status: 'holding', base})
    await clock.advanceTimersByTimeAsync(1_000)
    expect(probed.state()).toEqual({status: 'connected', base})

    probed.dispose()
    await clock.advanceTimersByTimeAsync(10_000)
    expect(probed.state()).toEqual({status: 'disposed'})
    expect(probed.probes()).toBe(silentProbes + 1)
  })
})
