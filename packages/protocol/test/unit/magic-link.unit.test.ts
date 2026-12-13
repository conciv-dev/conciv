import {describe, expect, it} from 'vitest'
import {magicLinkUrl} from '../../src/magic-link.js'

describe('the magic link the engine prints', () => {
  it('puts the code in the fragment of the page it names, keeping its path, query and fragment, with or without a trailing slash, and into the query of a fragment that is a route, keeping every other param as written', () => {
    expect(magicLinkUrl('http://localhost:3000', '482913')).toBe('http://localhost:3000/#conciv_otp=482913')
    expect(magicLinkUrl('http://localhost:3000/', '482913')).toBe('http://localhost:3000/#conciv_otp=482913')
    expect(magicLinkUrl('http://localhost:3000/shop?item=1', '482913')).toBe(
      'http://localhost:3000/shop?item=1#conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/shop#tab=cart', '482913')).toBe(
      'http://localhost:3000/shop#tab=cart&conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#conciv_otp=111111', '482913')).toBe(
      'http://localhost:3000/#conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#/orders', '482913')).toBe(
      'http://localhost:3000/#/orders?conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#/orders?tab=2', '482913')).toBe(
      'http://localhost:3000/#/orders?tab=2&conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#/orders?conciv_otp=111111', '482913')).toBe(
      'http://localhost:3000/#/orders?conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#/orders?q=red%20blue&flag', '482913')).toBe(
      'http://localhost:3000/#/orders?q=red%20blue&flag&conciv_otp=482913',
    )
  })
})
