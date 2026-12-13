// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import {consumeMagicLinkCode} from '../../src/magic-link.js'

describe('taking the magic-link code from the page URL', () => {
  it('returns the code once and removes only it, from the fragment or from the query of a fragment that is a route, drops only the Next router mark from the history state, and ignores a page with no code or an empty one, keeping every other param as written', () => {
    history.replaceState(null, '', '/shop#tab=cart')
    expect(consumeMagicLinkCode()).toBeUndefined()
    expect(location.href).toBe('http://localhost:3000/shop#tab=cart')

    history.replaceState(null, '', '/#conciv_otp=')
    expect(consumeMagicLinkCode()).toBeUndefined()
    expect(location.href).toBe('http://localhost:3000/#conciv_otp=')

    history.replaceState(
      {__NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: {tree: 'root'}, __TSR_index: 2},
      '',
      '/shop#tab=cart&conciv_otp=482913',
    )
    expect(consumeMagicLinkCode()).toBe('482913')
    expect(location.href).toBe('http://localhost:3000/shop#tab=cart')
    expect(history.state).toEqual({__PRIVATE_NEXTJS_INTERNALS_TREE: {tree: 'root'}, __TSR_index: 2})

    history.replaceState(null, '', '/#/orders?conciv_otp=482913')
    expect(consumeMagicLinkCode()).toBe('482913')
    expect(location.href).toBe('http://localhost:3000/#/orders')

    history.replaceState(null, '', '/#/orders?tab=2&conciv_otp=482913')
    expect(consumeMagicLinkCode()).toBe('482913')
    expect(location.href).toBe('http://localhost:3000/#/orders?tab=2')
    expect(consumeMagicLinkCode()).toBeUndefined()

    history.replaceState(null, '', '/#/orders?q=red%20blue&flag&conciv_otp=482913')
    expect(consumeMagicLinkCode()).toBe('482913')
    expect(location.href).toBe('http://localhost:3000/#/orders?q=red%20blue&flag')
  })
})
