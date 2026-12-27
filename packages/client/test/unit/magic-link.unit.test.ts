// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import {magicLinkUrl} from '@conciv/protocol/magic-link'
import {consumeMagicLinkCode} from '../../src/magic-link.js'

describe('taking the magic-link code from the page URL', () => {
  it('returns the code once wherever it sits in the fragment, leaves the page URL the link was made from, drops only the Next router mark from the history state, and ignores a page with no code or an empty one', () => {
    history.replaceState(null, '', '/shop#tab=cart')
    expect(consumeMagicLinkCode()).toBeUndefined()
    expect(location.href).toBe('http://localhost:3000/shop#tab=cart')

    history.replaceState(null, '', '/#conciv_otp=')
    expect(consumeMagicLinkCode()).toBeUndefined()
    expect(location.href).toBe('http://localhost:3000/#conciv_otp=')

    const pages = [
      'http://localhost:3000/',
      'http://localhost:3000/#section',
      'http://localhost:3000/shop#tab=cart',
      'http://localhost:3000/#/dashboard',
      'http://localhost:3000/#/dashboard?tab=2',
    ]
    for (const page of pages) {
      history.replaceState(null, '', magicLinkUrl(page, '482913'))
      expect(consumeMagicLinkCode()).toBe('482913')
      expect(location.href).toBe(page)
      expect(consumeMagicLinkCode()).toBeUndefined()
    }

    history.replaceState(null, '', '/#/dashboard?conciv_otp=482913&tab=2')
    expect(consumeMagicLinkCode()).toBe('482913')
    expect(location.href).toBe('http://localhost:3000/#/dashboard?tab=2')

    history.replaceState(
      {__NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: {tree: 'root'}, __TSR_index: 2},
      '',
      '/shop#tab=cart?conciv_otp=482913',
    )
    expect(consumeMagicLinkCode()).toBe('482913')
    expect(location.href).toBe('http://localhost:3000/shop#tab=cart')
    expect(history.state).toEqual({__PRIVATE_NEXTJS_INTERNALS_TREE: {tree: 'root'}, __TSR_index: 2})
  })
})
