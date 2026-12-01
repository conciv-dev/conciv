import {describe, expect, test} from 'vitest'
import {matchesUrl, readHostKey, readHostKeys} from '../../src/match-pattern.js'

describe('a match pattern selects the pages a variant may change', () => {
  test.for<[string, string, boolean]>([
    ['*://shop.test/*', 'http://shop.test:8080/cart?x=1', true],
    ['*://shop.test/*', 'https://www.shop.test/', false],
    ['*://*.shop.test/*', 'https://www.shop.test/a/b', true],
    ['*://*.shop.test/*', 'https://shop.test/', true],
    ['*://*.shop.test/*', 'https://notshop.test/', false],
    ['https://shop.test/cart*', 'http://shop.test/cart', false],
    ['https://shop.test/cart*', 'https://shop.test/cart/items', true],
    ['*://*/*', 'https://shop.test/', false],
    ['*://shop.test/*', 'file:///shop.test/', false],
  ])('%s on %s is %s', ([pattern, address, expected]) => {
    expect(matchesUrl(pattern, new URL(address))).toBe(expected)
  })

  test('a site is stored under its pattern host and found from any subdomain', () => {
    expect([readHostKey('*://*.shop.test/*'), readHostKey('https://www.shop.test/*'), readHostKey('*://*/*')]).toEqual([
      'shop.test',
      'www.shop.test',
      undefined,
    ])
    expect(readHostKeys('a.b.shop.test')).toEqual(['a.b.shop.test', 'b.shop.test', 'shop.test', 'test'])
  })
})
