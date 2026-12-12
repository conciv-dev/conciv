import {describe, expect, it} from 'vitest'
import {magicLinkUrl, takeMagicLinkCode, type LinkCode} from '../../src/magic-link.js'

describe('the magic link the engine prints', () => {
  it('puts the code in the fragment of the page it names, keeping its path, query and fragment, with or without a trailing slash, after a hash route as its query, marks a link handed to an agent, and taking the code back out gives the page it names and who the link was for', () => {
    const user = (code: string): LinkCode => ({code, opener: 'user'})
    expect(magicLinkUrl('http://localhost:3000', user('482913'))).toBe('http://localhost:3000/#conciv_otp=482913')
    expect(magicLinkUrl('http://localhost:3000/', user('482913'))).toBe('http://localhost:3000/#conciv_otp=482913')
    expect(magicLinkUrl('http://localhost:3000/shop?item=1', user('482913'))).toBe(
      'http://localhost:3000/shop?item=1#conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/shop#tab=cart', user('482913'))).toBe(
      'http://localhost:3000/shop#tab=cart&conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#conciv_otp=111111', user('482913'))).toBe(
      'http://localhost:3000/#conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#/orders', user('482913'))).toBe(
      'http://localhost:3000/#/orders?conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/#/orders?status=open', user('482913'))).toBe(
      'http://localhost:3000/#/orders?status=open&conciv_otp=482913',
    )
    expect(magicLinkUrl('http://localhost:3000/docs#install', user('482913'))).toBe(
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
    expect(pages.map((page) => takeMagicLinkCode(magicLinkUrl(page, user('482913'))))).toEqual(
      pages.map((href) => ({code: '482913', opener: 'user', href})),
    )
    const agentLink = magicLinkUrl('http://localhost:3000/#/orders', {code: '482913', opener: 'agent'})
    expect(agentLink).toBe('http://localhost:3000/#/orders?conciv_otp=482913&conciv_opener=agent')
    expect(takeMagicLinkCode(agentLink)).toEqual({
      code: '482913',
      opener: 'agent',
      href: 'http://localhost:3000/#/orders',
    })
    expect(takeMagicLinkCode('http://localhost:3000/#/orders')).toBeUndefined()
  })
})
