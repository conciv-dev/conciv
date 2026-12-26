import {describe, expect, it} from 'vitest'
import type {SweptAsset} from '../../src/model/sweep.js'
import {sweepMachine} from '../../src/store/sweep-machine.js'
import type {Retention} from '../../src/pairing/retention.js'

describe('the sweep a byte ceiling forces', () => {
  const NOW = 1_000_000

  const RETENTION: Retention = {graceMs: 1000, ceilingBytes: 300, perSweep: 8}

  const asset = (input: {
    readonly digest: string
    readonly bytes: number
    readonly age: number
    readonly reachable: boolean
  }): SweptAsset => ({
    digest: input.digest,
    bytes: input.bytes,
    at: NOW - input.age,
    reachable: input.reachable,
  })

  const sweep = (assets: readonly SweptAsset[], retention: Retention = RETENTION) =>
    sweepMachine({assets, now: NOW, retention})

  it('takes the oldest assets a kept run still names only while the directory is over its ceiling', () => {
    const decided = sweep([
      asset({digest: 'oldest', bytes: 200, age: 5000, reachable: true}),
      asset({digest: 'older', bytes: 150, age: 4000, reachable: true}),
      asset({digest: 'newest', bytes: 100, age: 3000, reachable: true}),
    ])
    expect(decided.take).toEqual(['oldest'])
    expect(decided.held).toBe(250)
    expect(decided.bytes).toBe(200)
    expect(decided.stopped).toBe('under the ceiling')
  })

  it('leaves every asset inside the grace period alone and says nothing is left to take', () => {
    const decided = sweep([
      asset({digest: 'fresh', bytes: 400, age: 10, reachable: false}),
      asset({digest: 'also-fresh', bytes: 100, age: 20, reachable: true}),
    ])
    expect(decided.take).toEqual([])
    expect(decided.held).toBe(500)
    expect(decided.stopped).toBe('nothing left to take')
  })

  it('stops when the budget for one sweep is spent and says so', () => {
    const many = Array.from({length: 4}, (_unused, at) =>
      asset({digest: `dead-${String(at)}`, bytes: 10, age: 5000 + at, reachable: false}),
    )
    const decided = sweep(many, {...RETENTION, perSweep: 2})
    expect(decided.take).toEqual(['dead-3', 'dead-2'])
    expect(decided.stopped).toBe('budget spent')
  })
})
