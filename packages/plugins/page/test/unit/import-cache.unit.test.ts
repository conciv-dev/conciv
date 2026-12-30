import {describe, expect, it} from 'vitest'
import {memoizeImport} from '../../src/import-cache.js'

describe('loading a page capture library', () => {
  it('shares the pending import, retries a rejection and keeps the successful import', async () => {
    const first = Promise.withResolvers<string>()
    const retry = Promise.resolve('loaded')
    const attempts = [first.promise, retry]
    const load = memoizeImport(() => attempts.shift() ?? Promise.reject(new Error('unexpected import')))
    const pending = load()
    expect(load()).toBe(pending)
    const failure = new Error('blocked')
    first.reject(failure)
    await expect(pending).rejects.toBe(failure)
    const loaded = load()
    await expect(loaded).resolves.toBe('loaded')
    expect(load()).toBe(loaded)
  })
})
