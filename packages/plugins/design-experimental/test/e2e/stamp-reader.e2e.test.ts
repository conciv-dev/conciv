import {describe, expect, test} from 'vitest'
import {readDom} from '../../src/page/dom-reader.js'
import {readStamps} from '../../src/page/stamp-reader.js'
import {KEY_ATTRIBUTE, SITE_ATTRIBUTE} from '../../src/page/stamps.js'

describe('the page reads the stamp off the element that carries it', () => {
  test('a stamped element reports the key and site it carries under the hash the dom reader gave it, and an unstamped wrapper is the parent of neither', () => {
    const host = document.createElement('div')
    const card = document.createElement('section')
    card.setAttribute(KEY_ATTRIBUTE, 'aBcD')
    card.setAttribute(SITE_ATTRIBUTE, 'src/card.tsx:3:5')
    const plain = document.createElement('div')
    const heading = document.createElement('h2')
    heading.setAttribute(KEY_ATTRIBUTE, 'eFgH')
    heading.setAttribute(SITE_ATTRIBUTE, 'src/card.tsx:5:9')
    plain.append(heading)
    card.append(plain)
    host.append(card)
    document.body.append(host)

    const dom = readDom({root: host})
    const stamps = readStamps({root: host})
    const cardHash = dom.root.children[0]?.hash ?? ''
    const headingHash = dom.root.children[0]?.children[0]?.children[0]?.hash ?? ''

    expect(stamps).toEqual([
      {hash: cardHash, key: 'aBcD', site: 'src/card.tsx:3:5', tag: 'section', parent: null},
      {hash: headingHash, key: 'eFgH', site: 'src/card.tsx:5:9', tag: 'h2', parent: cardHash},
    ])
  })
})
