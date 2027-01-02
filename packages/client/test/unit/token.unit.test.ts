// @vitest-environment happy-dom
import {describe, expect, test} from 'vitest'
import {makeBrowserEngineConnection} from '../../src/promise/index.js'

describe('a browser that refuses site storage', () => {
  type Refusal = {readonly refuses: 'every read of localStorage' | 'every call on localStorage'; readonly name: string}

  const refused = (name: string): never => {
    throw new DOMException('site storage is refused', name)
  }

  const refusingStorage = (name: string): Storage => ({
    length: 0,
    key: () => refused(name),
    getItem: () => refused(name),
    setItem: () => refused(name),
    removeItem: () => refused(name),
    clear: () => refused(name),
  })

  const it = test.extend<{refuse: (refusal: Refusal) => void}>({
    refuse: async ({task: _task}, use) => {
      const held = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
      await use(({refuses, name}) =>
        Object.defineProperty(globalThis, 'localStorage', {
          configurable: true,
          get: refuses === 'every read of localStorage' ? () => refused(name) : () => refusingStorage(name),
        }),
      )
      if (held === undefined) Reflect.deleteProperty(globalThis, 'localStorage')
      else Object.defineProperty(globalThis, 'localStorage', held)
    },
  })

  const refusals: Refusal[] = [
    {refuses: 'every read of localStorage', name: 'SecurityError'},
    {refuses: 'every call on localStorage', name: 'SecurityError'},
    {refuses: 'every call on localStorage', name: 'QuotaExceededError'},
  ]

  it.for(refusals)(
    'still gets an engine connection when it answers $name to $refuses, which reads as no login held rather than taking the page down',
    ({refuses, name}, {refuse}) => {
      refuse({refuses, name})

      const connection = makeBrowserEngineConnection('http://127.0.0.1:4096')

      expect(connection.trust.isTrusted()).toBe(false)
      expect(connection.trust.status()).toBe('checking')

      connection.dispose()
      expect(connection.trust.status()).toBe('unreachable')
    },
  )
})
