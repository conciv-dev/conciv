import {describe, expect, it} from 'vitest'
import {loadCorpus, loadPageSides} from '../../src/corpus/corpus.js'

describe('the labelled corpus', () => {
  it('loads nine pages as two trees and the gold links the reference scored', async () => {
    const pages = await loadCorpus()

    expect(Object.fromEntries(pages.map((page) => [page.page, page.gold.length]))).toEqual({
      'chal1-figma': 133,
      'chal1-figma-div': 130,
      'chal1-figma2': 98,
      'chal1-figma3': 37,
      'chal1-figma4': 396,
      'tag2-figma4-3': 530,
      'tag2-figma4-3-div': 471,
      'tag2-figma5-2': 296,
      'tag2-figma5-2-div': 280,
    })

    const [first] = pages
    expect(first?.kind).toBe('fom-dom')
    expect(Object.keys(first?.left.byKey ?? {})).toHaveLength(153)
    expect(Object.keys(first?.right.byKey ?? {})).toHaveLength(162)
    expect(first?.gold.every((link) => link.claim === 'defended')).toBe(true)

    const node = first?.left.byKey['408:1230']
    const hero = node && 'kind' in node ? node : null
    expect(hero?.kind).toBe('text')
    expect(hero?.text?.content).toMatch(/^A good design is not only/)

    const row = first?.right.byKey['1']
    const main = row && 'tag' in row ? row : null
    expect(main?.tag).toBe('main')
    expect(main?.children).toHaveLength(6)

    const tagged = pages.find((page) => page.page === 'chal1-figma4')
    const stacked = tagged?.left.byKey['54:8622']
    const scrolled = tagged?.left.byKey['54:8712']
    expect(stacked && 'reflow' in stacked ? stacked.reflow : null).toEqual({kind: 'stack', minChildWidth: 210})
    expect(scrolled && 'reflow' in scrolled ? scrolled.reflow : null).toEqual({kind: 'scroll', minChildWidth: null})

    const sides = await loadPageSides('chal1-figma')
    expect(Object.keys(sides.dom.byKey)).toHaveLength(162)
    expect(sides.styles.byKey['1']?.properties).toEqual({
      'background-color': 'rgb(0, 0, 0)',
      color: 'rgb(255, 255, 255)',
    })
  })
})
