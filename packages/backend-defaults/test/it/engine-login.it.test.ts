import {describe, expect} from 'vitest'
import {test} from '../utils/engine-test.js'
import {CODE_LIFETIME_MS, makeCodeStore} from '../../src/engine/engine-login.js'

describe('login code', () => {
  test('the fifth wrong code voids the code and is refused as expired, the engine prints a new code at once, and that code is trusted', async ({
    hostLogged,
    untrusted,
  }) => {
    const printed: string[] = []
    const engine = await hostLogged(({attributes}) => {
      if (typeof attributes?.code === 'string') printed.push(attributes.code)
    })
    const browser = untrusted(engine)
    await browser.rpc.auth.requestCode({})
    const [first] = printed
    const wrong = String((Number(first) + 1) % 1_000_000).padStart(6, '0')

    const tryWrong = () => browser.rpc.auth.exchange({code: wrong})
    expect(await tryWrong()).toEqual({refused: 'mismatch'})
    expect(await tryWrong()).toEqual({refused: 'mismatch'})
    expect(await tryWrong()).toEqual({refused: 'mismatch'})
    expect(await tryWrong()).toEqual({refused: 'mismatch'})
    expect(printed).toHaveLength(1)
    expect(await tryWrong()).toEqual({refused: 'expired'})
    expect(printed).toHaveLength(2)
    expect(printed[1]).not.toBe(first)
    expect(await browser.rpc.auth.exchange({code: printed[1] ?? ''})).toEqual({token: expect.any(String)})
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
