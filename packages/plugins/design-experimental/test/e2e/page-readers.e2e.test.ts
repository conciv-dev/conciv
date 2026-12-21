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
