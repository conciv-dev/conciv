import {describe, expect} from 'vitest'
import {test} from '../utils/engine-test.js'
import {CODE_LIFETIME_MS, makeCodeStore} from '../../src/engine/engine-login.js'

describe('login code', () => {
  test('the engine prints the code with logs off, the fifth wrong code voids the code and is refused as expired, the engine prints a new code at once that no log row holds even at debug, the log drain the host passes gets the engine events only at the level and never the code, and that code is trusted', async ({
    announced,
    connect,
    untrusted,
  }) => {
    const printed: string[] = []
    const drained: Array<Readonly<Record<string, unknown>>> = []
    const engine = await announced(
      ({code}) => printed.push(code),
      {logLevel: 'off'},
      ({event}) => drained.push(event),
    )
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
    expect(drained).toEqual([])
    const trusted = connect(engine)
    await engine.setting({scope: 'project', namespace: 'conciv', key: 'logLevel', value: 'debug'})
    const readLevel = async () => {
      const levels = await trusted.logs.level()
      const first = await levels.next()
      await levels.return()
      return first.done === true ? undefined : first.value.level
    }
    await expect.poll(readLevel).toBe('debug')
    expect(await tryWrong()).toEqual({refused: 'expired'})
    expect(printed).toHaveLength(2)
    expect(printed[1]).not.toBe(first)
    await expect
      .poll(async () => (await trusted.logs.query({text: 'rpc auth.exchange', limit: 10})).events)
      .not.toEqual([])
    expect((await trusted.logs.query({text: printed[1] ?? '', limit: 10})).events).toEqual([])
    expect(drained).toContainEqual(expect.objectContaining({message: 'rpc auth.exchange'}))
    expect(JSON.stringify(drained)).not.toContain(printed[1])
    expect(await browser.rpc.auth.exchange({code: printed[1] ?? ''})).toEqual({token: expect.any(String)})
  })

  test('a code is trusted once inside its lifetime and refused after it', () => {
    const clock = {now: 0}
    const store = makeCodeStore({now: () => clock.now, runtime: {runFork: () => undefined}, announce: () => undefined})
    const first = store.issue()
    clock.now = CODE_LIFETIME_MS - 1

    expect(store.exchange(first.code)).toBe('trusted')
    expect(store.exchange(first.code)).toBe('expired')

    const second = store.issue()
    clock.now += CODE_LIFETIME_MS

    expect(store.exchange(second.code)).toBe('expired')
  })
})
