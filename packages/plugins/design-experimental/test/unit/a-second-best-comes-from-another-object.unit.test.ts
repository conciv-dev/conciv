import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import {testMatchers} from '../utils/matchers.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {readDiffers, readLineage} from '../../src/pairing/settled.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a second best that comes from another object', () => {
  it('keeps a pair whose runner-up is the element it already chose, and doubts one two sibling elements both answer', async () => {
    const sectionBox = {x: 0, y: 0, w: 400, h: 200}
    const headingBox = {x: 0, y: 0, w: 400, h: 40}
    const cardBox = {x: 0, y: 40, w: 200, h: 160}
    const designed = (): Tree<FomNode> => {
      const heading = framed({key: 'heading', kind: 'text', box: headingBox, text: 'Our team', children: []})
      const card = framed({key: 'card', kind: 'frame', box: cardBox, text: 'Ada Lovelace', children: []})
      const root = framed({key: 'section', kind: 'frame', box: sectionBox, text: null, children: [heading, card]})
      return {root, byKey: {section: root, heading, card}}
    }
    const keyed = (nodes: readonly DomNode[]): Readonly<Record<string, DomNode>> =>
      Object.fromEntries(nodes.map((node) => [node.key, node]))
    const besides = (at: string): readonly DomNode[] => [
      element({key: `${at}/nav`, tag: 'nav', box: {x: 0, y: 0, w: 60, h: 20}, text: 'Home', children: []}),
      element({key: `${at}/heading`, tag: 'h2', box: headingBox, text: 'Our team', children: []}),
      element({
        key: `${at}/aside`,
        tag: 'aside',
        box: {x: 300, y: 40, w: 100, h: 160},
        text: 'Sidebar notes',
        children: [],
      }),
      element({
        key: `${at}/foot`,
        tag: 'footer',
        box: {x: 0, y: 180, w: 400, h: 20},
        text: 'All rights reserved',
        children: [],
      }),
    ]
    const wrapped = (): Tree<DomNode> => {
      const card = element({key: '/body/main/card', tag: 'div', box: cardBox, text: 'Ada Lovelace', children: []})
      const inside = [...besides('/body/main'), card]
      const main = element({key: '/body/main', tag: 'main', box: sectionBox, text: null, children: inside})
      const body = element({key: '/body', tag: 'body', box: sectionBox, text: null, children: [main]})
      return {root: body, byKey: keyed([body, main, ...inside])}
    }
    const twinned = (): Tree<DomNode> => {
      const one = element({key: '/body/one', tag: 'div', box: cardBox, text: 'Ada Lovelace', children: []})
      const other = element({key: '/body/other', tag: 'div', box: cardBox, text: 'Ada Lovelace', children: []})
      const inside = [...besides('/body'), one, other]
      const body = element({key: '/body', tag: 'body', box: sectionBox, text: null, children: inside})
      return {root: body, byKey: keyed([body, ...inside])}
    }
    const pairedAgainst = (page: Tree<DomNode>) =>
      Effect.runPromise(
        Effect.gen(function* settle() {
          const composed = yield* composedPairing()
          return yield* runPairing({
            kind: 'fom-dom',
            left: designed(),
            right: page,
            seeds: [],
            previous: null,
            explained: null,
            carried: null,
            pairing: {...composed.pairing, matchers: testMatchers()},
            deadline: {ms: 30_000},
            rules: MEASURED_TOLERANCES,
            dialect: NO_DIALECT,
            band: MEASURED_BAND,
            keep: CANDIDATES_KEPT,
            revision: 'r1',
          })
        }),
      )
    const twins = twinned()
    const apart = readDiffers(readLineage(twins))

    expect(
      apart({model: 'dom', key: '/body/one'}, {model: 'dom', key: '/body/other'}),
      'two elements rendered from one call site share a parent, a shape and a box, and are two objects all the same',
    ).toBe(true)
    expect(
      apart({model: 'dom', key: '/body'}, {model: 'dom', key: '/body/one'}),
      'an element and the one holding it are one object read at two granularities',
    ).toBe(false)

    const wrapping = await pairedAgainst(wrapped())
    const sectionPair = wrapping.value.edges.find((edge) => edge.left.key === 'section')

    expect(
      sectionPair === undefined ? null : ['/body', '/body/main'].includes(sectionPair.right.key),
      'the page wraps its section, so the two readings of it are one object and either of them is the pair',
    ).toBe(true)
    expect(sectionPair?.margin).toBeGreaterThanOrEqual(MEASURED_BAND.margin)
    expect(
      wrapping.value.edges.find((edge) => edge.left.key === 'card')?.right.key,
      'and the one card the wrapping page renders is still paired',
    ).toBe('/body/main/card')

    const paired = await pairedAgainst(twins)
    const stood = paired.value.standings.find((entry) => entry.at.left.key === 'card')

    expect(
      stood?.standing.state,
      'two sibling cards are two objects, so neither of them separates the card from the other, and a margin that separates nothing is no evidence the seat is wrong: the pairing keeps it and says it is tentative',
    ).toBe('tentative')
    expect(
      paired.value.edges.filter((edge) => edge.left.key === 'card').map((edge) => edge.margin < MEASURED_BAND.margin),
      'and the one seat it took carries the margin it could not separate on, so a reader can see it and decline to act on it',
    ).toEqual([true])
  })
})
