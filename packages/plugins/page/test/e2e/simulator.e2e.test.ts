import {createRoot} from 'solid-js'
import {describe, expect, it} from 'vitest'
import {makeSimulator} from '../../src/simulator.js'
import {useLog} from '@conciv/frontend-plugin-api/host'

describe('the page listens for the end of each accepted queue', () => {
  it('replaces only the matching listener and handles an already cancelled queue', () => {
    const original = new AbortController()
    const replacement = new AbortController()
    const other = new AbortController()
    const {simulator, dispose} = createRoot((release) => ({
      dispose: release,
      simulator: makeSimulator({
        log: useLog(),
        session: () => null,
        taskTimeoutMs: () => undefined,
        onStop: () => {},
      }),
    }))
    simulator.acceptQueue('first', original.signal)
    simulator.acceptQueue('second', other.signal)
    simulator.acceptQueue('first', replacement.signal)
    original.abort()
    expect(simulator.queueStopped('first')).toBe(false)
    replacement.abort()
    expect(simulator.queueStopped('first')).toBe(true)
    expect(simulator.queueStopped('second')).toBe(false)
    simulator.acceptQueue('third', original.signal)
    expect(simulator.queueStopped('third')).toBe(true)
    dispose()
  })
})
