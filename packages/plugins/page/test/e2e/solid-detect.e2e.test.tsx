import 'solid-js'
import {describe, expect, it} from 'vitest'
import {detectSolidHost} from '../../src/solid/detect.js'

describe('detecting a Solid host', () => {
  it('finds the host module on a Solid page', () => {
    expect(detectSolidHost()).toMatchObject({kind: 'host', host: {url: expect.stringMatching(/solid-js/)}})
  })
})
