import {describe, expect, test} from 'vitest'
import {screenHeight} from '../../src/page/mirror.js'

describe('a width implies a plausible height rather than an invented one', () => {
  const TALL = 4000

  test('a phone width gets a phone screen, a laptop width a laptop screen, a wide width the widest screen, and a height shorter than the screen is kept as asked', () => {
    expect(screenHeight({width: 390, height: TALL})).toBe(844)
    expect(screenHeight({width: 1280, height: TALL})).toBe(900)
    expect(screenHeight({width: 2560, height: TALL})).toBe(1080)
    expect(screenHeight({width: 1280, height: 600})).toBe(600)
  })
})
