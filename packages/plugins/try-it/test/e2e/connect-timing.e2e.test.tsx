import {createRoot, untrack, type JSX} from 'solid-js'
import {describe, expect, test, vi} from 'vitest'
import {log} from 'evlog'
import {QueryClient, QueryClientProvider} from '@conciv/client'
import {ConnectProvider, createConnect, useConnect, type ConnectInput, type TryItConnect} from '../../src/connect.js'
import {tryItErrors} from '../../src/errors/errors.js'

describe('the try-it plugin while no local engine answers', () => {
  const base = 'http://127.0.0.1:7357'
  const silentProbes = 7
  const timings = {probeMs: 100, holdMs: 1_000, slowMs: 10_000}

  type Probed = {
    readonly connect: TryItConnect
    readonly probes: () => number
    readonly covered: () => readonly string[]
    readonly cover: () => () => void
    readonly dispose: () => void
  }

  function Host(props: {input: ConnectInput; bind: (connect: TryItConnect) => void}): JSX.Element {
    untrack(() => props.bind(createConnect(props.input)))
    return undefined
  }

  const it = test.extend<{clock: typeof vi; probed: Probed}>({
    clock: async ({task: _task}, use) => {
      await use(vi.useFakeTimers())
      vi.useRealTimers()
    },
    probed: async ({clock: _clock}, use) => {
      const queryClient = new QueryClient()
      const covered: string[] = []
      const bound: {connect?: TryItConnect} = {}
      let probes = 0
      const probe = () => {
        probes += 1
        return probes > silentProbes ? Promise.resolve(base) : Promise.reject(tryItErrors.PROBE_SILENT())
      }
      const host = createRoot((dispose) => ({
        tree: (
          <QueryClientProvider client={queryClient}>
            <Host input={{timings, probe, log}} bind={(connect) => void (bound.connect = connect)} />
          </QueryClientProvider>
        ),
        dispose,
      }))
      const connect = bound.connect

      if (!connect) throw new Error('the host built no connection')

      function Reader(): JSX.Element {
        covered.push(useConnect().state().status)
        return undefined
      }

      const cover = () =>
        createRoot((dispose) => ({
          tree: (
            <ConnectProvider connect={connect}>
              <Reader />
            </ConnectProvider>
          ),
          dispose,
        })).dispose

      await use({connect, probes: () => probes, covered: () => covered, cover, dispose: host.dispose})
      host.dispose()
      queryClient.clear()
    },
  })

  it('waits twice as long between probes each time, up to five times the probe interval, and connects once a probe answers, though every silent probe failed at once, while the cover it provides mounts and unmounts without a second machine', async ({
    clock,
    probed,
  }) => {
    const seen: number[] = []
    for (const wait of [99, 1, 199, 1, 399, 1, 499, 1, 499, 1]) {
      await clock.advanceTimersByTimeAsync(wait)
      seen.push(probed.probes())
    }
    expect(seen).toEqual([2, 3, 3, 4, 4, 5, 5, 6, 6, 7])
    expect(probed.connect.state()).toMatchObject({status: 'probing'})

    const probing = probed.probes()
    const timers = vi.getTimerCount()
    probed.cover()()
    const mounted = probed.cover()
    expect(probed.probes()).toBe(probing)
    expect(vi.getTimerCount()).toBe(timers)

    await clock.advanceTimersByTimeAsync(500)
    expect(probed.connect.state()).toMatchObject({status: 'holding', base})
    await clock.advanceTimersByTimeAsync(1_000)
    expect(probed.connect.state()).toEqual({status: 'connected', base})

    mounted()
    probed.cover()()
    expect(probed.covered()).toEqual(['probing', 'probing', 'connected'])
    expect(probed.probes()).toBe(silentProbes + 1)

    probed.dispose()
    await clock.advanceTimersByTimeAsync(10_000)
    expect(probed.connect.state()).toEqual({status: 'disposed'})
    expect(probed.probes()).toBe(silentProbes + 1)
    expect(vi.getTimerCount()).toBe(0)
  })
})
