import {describe, expect, test} from 'vitest'
import {readComTree, stampEdges} from '../../src/identity/trees.js'
import {contentMoved, readPairedFingerprints, reviveMapping, type Mapping} from '../../src/model/mapping.js'
import {readDom} from '../../src/page/dom-reader.js'
import {readStamps} from '../../src/page/stamp-reader.js'
import {KEY_ATTRIBUTE, SITE_ATTRIBUTE} from '../../src/page/stamps.js'

describe('a settled page is read back after a move and paired again after an edit', () => {
  const CONTEXT = {project: 'p', session: 's', page: 'page', route: '/sale'}

  const stamped = (tag: string, key: string, line: number): HTMLElement => {
    const element = document.createElement(tag)
    element.setAttribute(KEY_ATTRIBUTE, key)
    element.setAttribute(SITE_ATTRIBUTE, `src/card.tsx:${String(line)}:5`)
    return element
  }

  const sides = (host: HTMLElement) => ({
    left: readComTree({stamps: readStamps({root: host}), openings: [], context: CONTEXT}),
    right: readDom({root: host}),
  })

  const settled = (host: HTMLElement): Mapping => {
    const read = sides(host)
    const edges = stampEdges(readStamps({root: host})).filter((edge) => edge.kind === 'com-dom')
    const mapping = reviveMapping({
      edges,
      standings: edges.map((edge) => ({node: edge.left, standing: {state: 'matched', edge, runs: 1}})),
      revision: 1,
      fingerprints: null,
    })
    return {...mapping, fingerprints: readPairedFingerprints({mapping, ...read})}
  }

  const build = () => {
    const host = document.createElement('div')
    const card = stamped('section', 'aBcD', 3)
    const heading = stamped('h2', 'eFgH', 5)
    heading.textContent = 'Spring sale'
    const note = stamped('p', 'iJkL', 7)
    note.textContent = 'Ends Friday'
    card.append(heading, note)
    host.append(card)
    document.body.replaceChildren(host)
    return {host, card, heading}
  }

  test('an inserted sibling renumbers the page without touching what its neighbours say', () => {
    const {host, card, heading} = build()
    const mapping = settled(host)
    const before = Object.keys(readDom({root: host}).byKey)

    const spacer = document.createElement('span')
    spacer.style.cssText = 'position:fixed;width:0;height:0'
    card.insertBefore(spacer, heading)
    const after = sides(host)

    expect(Object.keys(after.right.byKey)).not.toEqual(before)
    expect(contentMoved({mapping, ...after})).toBe(false)
  })

  test('an edit to one node is seen even though every key stayed where it was', () => {
    const {host, heading} = build()
    const mapping = settled(host)
    const before = Object.keys(readDom({root: host}).byKey)

    heading.textContent = 'Autumn sale'
    const after = sides(host)

    expect(Object.keys(after.right.byKey)).toEqual(before)
    expect(contentMoved({mapping, ...after})).toBe(true)
  })
})
