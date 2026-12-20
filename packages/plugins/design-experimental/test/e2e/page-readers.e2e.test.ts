import {describe, expect, test} from 'vitest'
import type {Declaration} from '../../src/model/declaration.js'
import {readCssom} from '../../src/page/cssom-reader.js'
import {readDom} from '../../src/page/dom-reader.js'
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
    const cardHash = dom.root.children[0]?.hash ?? ''
    const headingHash = dom.root.children[0]?.children[0]?.hash ?? ''
    const cardStyle = cssom.byKey[cardHash]
    const headingStyle = cssom.byKey[headingHash]

    expect(dom.byKey[headingHash]?.text).toBe('Spring sale')
    expect(named(cardStyle?.declarations ?? [], 'gap')).toMatchObject([{value: '0px', specificity: [0, 1, 0]}])
    expect(named(cardStyle?.declarations ?? [], '--card-space')).toMatchObject([{value: '4px'}])
    expect(named(headingStyle?.declarations ?? [], 'gap')).toEqual([])
    expect(named(headingStyle?.declarations ?? [], '--card-space')).toEqual([])
    expect(headingStyle?.properties).not.toHaveProperty('--card-space')
  })
})

describe('a width the page cannot be shown at is reported, never guessed', () => {
  test('with no viewport plugin to show it, a phone width is measured nowhere and comes back as missed, so the engine reports it pending', async () => {
    const asked = 390
    const before = document.documentElement.clientWidth

    const measurement = await measurePage({widths: [asked]}, {operations: [], signal: new AbortController().signal})

    expect(measurement.measured).toEqual([])
    expect(measurement.missed).toEqual([asked])
    expect(document.documentElement.clientWidth).toBe(before)
  })
})
