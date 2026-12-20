import {describe, expect, test} from 'vitest'
import {readDom} from '../../src/page/dom-reader.js'
import {readStamps} from '../../src/page/stamp-reader.js'
import {KEY_ATTRIBUTE, LIST_ATTRIBUTE, SITE_ATTRIBUTE} from '../../src/page/stamps.js'

describe('the page reads the stamp off the element that carries it', () => {
  test('a stamped element is keyed by the stamp it carries, a repeat is told apart by its list key, and an unstamped wrapper takes a path under the stamp above it', () => {
    const host = document.createElement('div')
    const card = document.createElement('section')
    card.setAttribute(KEY_ATTRIBUTE, 'aBcD')
    card.setAttribute(SITE_ATTRIBUTE, 'src/card.tsx:3:5')
    const plain = document.createElement('div')
    const heading = document.createElement('h2')
    heading.setAttribute(KEY_ATTRIBUTE, 'eFgH')
    heading.setAttribute(SITE_ATTRIBUTE, 'src/card.tsx:5:9')
    const features = ['Audit log', 'Custom domains'].map((feature) => {
      const item = document.createElement('li')
      item.setAttribute(KEY_ATTRIBUTE, 'iJkL')
      item.setAttribute(SITE_ATTRIBUTE, 'src/card.tsx:8:11')
      item.setAttribute(LIST_ATTRIBUTE, feature)
      return item
    })
    plain.append(heading, ...features)
    card.append(plain)
    host.append(card)
    document.body.replaceChildren(host)

    const dom = readDom({root: host})
    const stamps = readStamps({root: host})

    expect(stamps).toEqual([
      {node: '/aBcD', key: 'aBcD', site: 'src/card.tsx:3:5', list: null, tag: 'section', parent: null},
      {node: '/aBcD/eFgH', key: 'eFgH', site: 'src/card.tsx:5:9', list: null, tag: 'h2', parent: '/aBcD'},
      {
        node: '/aBcD/iJkL@Audit log',
        key: 'iJkL',
        site: 'src/card.tsx:8:11',
        list: 'Audit log',
        tag: 'li',
        parent: '/aBcD',
      },
      {
        node: '/aBcD/iJkL@Custom domains',
        key: 'iJkL',
        site: 'src/card.tsx:8:11',
        list: 'Custom domains',
        tag: 'li',
        parent: '/aBcD',
      },
    ])
    expect(dom.root.children[0]?.key).toBe('/aBcD')
    expect(dom.root.children[0]?.children[0]?.key).toBe('/aBcD/0')
    expect(dom.byKey['/aBcD/eFgH']?.tag).toBe('h2')
    expect(dom.byKey['/aBcD/iJkL@Custom domains']?.tag).toBe('li')
  })
})
