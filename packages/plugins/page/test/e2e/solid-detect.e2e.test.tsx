import 'solid-js'
import {describe, expect, it} from 'vitest'
import {detectSolidHost} from '../../src/solid/detect.js'

describe('detecting a Solid host', () => {
  it('finds the host module on a Solid page', () => {
    expect(detectSolidHost()).toMatchObject({kind: 'host', host: {url: expect.stringMatching(/solid-js/)}})
  })

  it('declines on a page with no Solid dev marker, which is what a production Solid build looks like', () => {
    const wasMarked = 'Solid$$' in globalThis
    Reflect.deleteProperty(globalThis, 'Solid$$')
    try {
      expect(detectSolidHost()).toEqual({kind: 'no-solid'})
    } finally {
      if (wasMarked) Reflect.set(globalThis, 'Solid$$', true)
    }
  })
})
