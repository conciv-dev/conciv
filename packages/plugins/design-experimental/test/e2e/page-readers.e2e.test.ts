import {describe, expect, test} from 'vitest'
import type {Declaration} from '../../src/model/declaration.js'
import {readCssom} from '../../src/page/cssom-reader.js'
import {readDom} from '../../src/page/dom-reader.js'
import {createMirrorSlot} from '../../src/page/mirror.js'
import {measurePage} from '../../src/page/runtime.js'

describe('the readers tell a declared zero from a property the page never declares', () => {
  const SHEET = '.card { display: flex; flex-direction: column; gap: 0px; --card-space: 4px }'

  const named = (declarations: readonly Declaration[], property: string) =>
    declarations.filter((declaration) => declaration.property === property)

  test('the card carries the zero gap and the custom property it declares, and the heading under it declares neither, so neither its declarations nor its properties carry them', () => {
    const host = document.createElement('div')
    const sheet = document.createElement('style')
    sheet.textContent = SHEET
    const card = document.createElement('div')
    card.className = 'card'
    const heading = document.createElement('h2')
    heading.textContent = 'Spring sale'
    card.append(heading)
    host.append(sheet, card)
    document.body.append(host)

    const dom = readDom({root: host})
    const cssom = readCssom({element: host})
    const cardKey = dom.root.children[0]?.key ?? ''
    const headingKey = dom.root.children[0]?.children[0]?.key ?? ''
    const cardStyle = cssom.byKey[cardKey]
    const headingStyle = cssom.byKey[headingKey]

    expect(dom.byKey[headingKey]?.text).toBe('Spring sale')
    expect(named(cardStyle?.declarations ?? [], 'gap')).toMatchObject([{value: '0px', specificity: [0, 1, 0]}])
    expect(named(cardStyle?.declarations ?? [], '--card-space')).toMatchObject([{value: '4px'}])
    expect(named(headingStyle?.declarations ?? [], 'gap')).toEqual([])
    expect(named(headingStyle?.declarations ?? [], '--card-space')).toEqual([])
    expect(headingStyle?.properties).not.toHaveProperty('--card-space')
  })
})

describe('the width the user is at is read from the live page itself', () => {
  test('asking for the width the page already has measures it live, says the reading was taken live, leaves nothing unserved, and never moves the viewport', async () => {
    const before = document.documentElement.clientWidth

    const measurement = await measurePage(
      {widths: [before], boundaries: []},
      {mirror: createMirrorSlot(), signal: new AbortController().signal},
    )

    const live = measurement.measured.filter((one) => one.taken.how === 'live')

    expect(live.map((one) => one.width)).toEqual([before])
    expect(live[0]?.interval).toMatchObject({from: expect.any(Number), to: expect.any(Number)})
    expect(live[0]?.interval.from).toBeLessThanOrEqual(before)
    expect(live[0]?.interval.to).toBeGreaterThanOrEqual(before)
    expect(document.documentElement.clientWidth).toBe(before)
  })
})

describe('the reader states the boxes the glyphs of an element own text occupy, apart from the box of the element itself', () => {
  const WIDE = 400

  const NOTHING = 0

  test('a paragraph wider than its own text states glyph boxes narrower than its box, states the boxes of a nested element own text under that element rather than under the paragraph, and states an element that draws no text of its own as drawing none rather than as unread', () => {
    const host = document.createElement('div')
    host.style.width = `${String(WIDE)}px`
    const paragraph = document.createElement('p')
    paragraph.style.margin = '0'
    const bold = document.createElement('b')
    bold.textContent = 'world'
    paragraph.append(document.createTextNode('Hello '), bold)
    host.append(paragraph)
    document.body.append(host)

    const dom = readDom({root: host})
    const paragraphKey = dom.root.children[0]?.key ?? ''
    const boldKey = dom.root.children[0]?.children[0]?.key ?? ''
    const read = dom.byKey[paragraphKey]
    const nested = dom.byKey[boldKey]
    const rightEdge = (boxes: readonly {x: number; w: number}[]) =>
      boxes.reduce((furthest, box) => Math.max(furthest, box.x + box.w), NOTHING)

    expect(read?.text, 'the paragraph own text is the text node it holds, not the text of the element inside it').toBe(
      'Hello',
    )
    expect(read?.box.w, 'the paragraph is as wide as the block it sits in').toBe(WIDE)
    expect(read?.textBoxes, 'the reader read this element, so it states boxes rather than nothing').not.toBeNull()
    expect(
      (read?.textBoxes ?? []).length,
      'the own text of the paragraph is drawn, so it occupies at least one box',
    ).toBeGreaterThan(NOTHING)
    expect(
      rightEdge(read?.textBoxes ?? []),
      'the glyphs of the paragraph own text stop well short of its right edge, which is the whole reason its box over-states what a pixel comparison should leave out for it',
    ).toBeLessThan(read?.box.w ?? NOTHING)
    expect(
      nested?.textBoxes,
      'the text of the nested element is its own, so its boxes are stated under it',
    ).not.toBeNull()
    expect((nested?.textBoxes ?? []).length).toBeGreaterThan(NOTHING)
    expect(
      Math.min(...(nested?.textBoxes ?? []).map((box) => box.x)),
      'the nested glyphs follow the paragraph own glyphs in the line, so neither element claims the other boxes',
    ).toBeGreaterThanOrEqual(rightEdge(read?.textBoxes ?? []))
    expect(
      dom.root.textBoxes,
      'the block holds no text of its own, which the reader states as no boxes rather than as a box it could not read',
    ).toEqual([])
  })
})
