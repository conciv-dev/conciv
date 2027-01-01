import {describe, expect, it} from 'vitest'
import {createComponent, createRoot} from 'solid-js'
import {createSimpleContext} from '../../src/simple-context.js'

describe('a simple context', () => {
  it('gives its hook the falsy value its provider supplied, and throws only where no provider is above the caller', () => {
    const {provider: MutedProvider, use: useMuted} = createSimpleContext({name: 'Muted', init: () => false})
    const seen: unknown[] = []

    const end = createRoot((dispose) => {
      createComponent(MutedProvider, {
        get children() {
          return createComponent(() => {
            seen.push(useMuted())

            return null
          }, {})
        },
      })

      return dispose
    })

    expect(seen).toEqual([false])
    expect(() => useMuted()).toThrow('useMuted called outside Muted')

    end()
  })
})
