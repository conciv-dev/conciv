import {describe, expect, test} from 'vitest'
import {CODE_LIFETIME_MS, makeCodeStore} from '../../src/engine/engine-login.js'

describe('login code', () => {
  test('the fifth wrong code voids the code and is refused as expired, the right code is refused after that, and the next request prints a new code that is trusted', () => {
    const printed: string[] = []
    const store = makeCodeStore({
      now: () => 0,
      runtime: {runFork: () => undefined},
      announce: ({attributes}) => printed.push(String(attributes?.code)),
    })
    const requester = {browser: 'Chrome 140 on macOS', origin: 'http://localhost:5173'}
    store.request(requester, false)
    const [code] = printed

    expect([1, 2, 3, 4, 5].map(() => store.exchange('wrong'))).toEqual([
      'mismatch',
      'mismatch',
      'mismatch',
      'mismatch',
      'expired',
    ])
    expect(store.exchange(code ?? '')).toBe('expired')

    store.request(requester, false)
    expect(printed).toHaveLength(2)
    expect(printed[1]).not.toBe(code)
    expect(store.exchange(printed[1] ?? '')).toBe('trusted')
  })

  test('a code is trusted once inside its lifetime and refused after it', () => {
    const clock = {now: 0}
    const store = makeCodeStore({now: () => clock.now, runtime: {runFork: () => undefined}})
    const first = store.issue()
    clock.now = CODE_LIFETIME_MS - 1

    expect(store.exchange(first.code)).toBe('trusted')
    expect(store.exchange(first.code)).toBe('expired')

    const second = store.issue()
    clock.now += CODE_LIFETIME_MS

    expect(store.exchange(second.code)).toBe('expired')
  })
})
