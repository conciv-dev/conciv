import {describe, expect, it} from 'vitest'
import {magicLinkUrl} from '../../src/magic-link.js'

describe('the magic link the engine prints', () => {
  it('appends the code to the fragment of the page it names, keeping its path, query and whatever the fragment already holds, joined as a parameter list or as a route, with or without a trailing slash', () => {
    expect(magicLinkUrl('http://localhost:3000', '482913')).toBe('http://localhost:3000/#conciv_otp=482913')
    expect(magicLinkUrl('http://localhost:3000/', '482913')).toBe('http://localhost:3000/#conciv_otp=482913')
    expect(magicLinkUrl('http://localhost:3000/shop?item=1', '482913')).toBe(
      'http://localhost:3000/shop?item=1#conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#section', '482913')).toBe(
      'http://localhost:3000/#section?conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/shop#tab=cart', '482913')).toBe(
      'http://localhost:3000/shop#tab=cart&conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#/dashboard', '482913')).toBe(
      'http://localhost:3000/#/dashboard?conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#/dashboard?tab=2', '482913')).toBe(
      'http://localhost:3000/#/dashboard?tab=2&conciv_otp=482913',
    )
  })
})
