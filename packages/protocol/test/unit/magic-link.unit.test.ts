import {describe, expect, it} from 'vitest'
import {magicLinkUrl, takeMagicLinkCode} from '../../src/magic-link.js'

describe('the magic link the engine prints', () => {
  it('puts the code in the fragment of the page it names, keeping its path, query and fragment, with or without a trailing slash, after a hash route as its query, and taking the code back out gives the page it names', () => {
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
    expect(magicLinkUrl('http://localhost:3000/#/orders?status=open', '482913')).toBe(
      'http://localhost:3000/#/orders?status=open&conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/docs#install', '482913')).toBe(
      'http://localhost:3000/docs#install?conciv_otp=482913',
    )
    const pages = [
      'http://localhost:3000/',
      'http://localhost:3000/shop?item=1',
      'http://localhost:3000/shop#tab=cart',
      'http://localhost:3000/#/orders',
      'http://localhost:3000/#/orders?status=open',
      'http://localhost:3000/docs#install',
    ]
    expect(pages.map((page) => takeMagicLinkCode(magicLinkUrl(page, '482913')))).toEqual(
      pages.map((href) => ({code: '482913', href})),
    )
    expect(takeMagicLinkCode('http://localhost:3000/#/orders')).toBeUndefined()
  })
})
