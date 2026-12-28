import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {testMatchers} from '../utils/matchers.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'

describe('a second best that comes from another object', () => {
  it('keeps a pair whose runner-up is the element it already chose, and refuses one two sibling elements both answer', async () => {
    const pageBox = {x: 0, y: 0, w: 400, h: 200}
    const cardBox = {x: 0, y: 0, w: 200, h: 200}
    const designed = (): Tree<FomNode> => {
      const card = framed({key: 'card', kind: 'frame', box: cardBox, text: 'Ada Lovelace', children: []})
      const root = framed({key: 'section', kind: 'frame', box: pageBox, text: null, children: [card]})
      return {root, byKey: {section: root, card}}
    }
    const keyed = (nodes: readonly DomNode[]): Readonly<Record<string, DomNode>> =>
      Object.fromEntries(nodes.map((node) => [node.key, node]))
    const wrapped = (): Tree<DomNode> => {
      const card = element({key: '/body/main/card', tag: 'div', box: cardBox, text: 'Ada Lovelace', children: []})
      const main = element({key: '/body/main', tag: 'main', box: pageBox, text: null, children: [card]})
      const body = element({key: '/body', tag: 'body', box: pageBox, text: null, children: [main]})
      return {root: body, byKey: keyed([body, main, card])}
    }
    const twinned = (): Tree<DomNode> => {
      const one = element({key: '/body/one', tag: 'div', box: cardBox, text: 'Ada Lovelace', children: []})
      const other = element({key: '/body/other', tag: 'div', box: cardBox, text: 'Ada Lovelace', children: []})
      const body = element({key: '/body', tag: 'body', box: pageBox, text: null, children: [one, other]})
      return {root: body, byKey: keyed([body, one, other])}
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

    const wrapping = await pairedAgainst(wrapped())
    const sectionPair = wrapping.value.edges.find((edge) => edge.left.key === 'section')

    expect(
      sectionPair === undefined ? null : ['/body', '/body/main'].includes(sectionPair.right.key),
      'the page wraps its section, so the two readings of it are one object and either of them is the pair',
    ).toBe(true)
    expect(sectionPair?.margin).toBeGreaterThanOrEqual(MEASURED_BAND.margin)
    expect(
      wrapping.value.at({kind: 'fom-dom', left: {model: 'fom', key: 'section'}, right: null}),
      'nothing about the section is unseparated, so it stands at no orphan',
    ).toBeNull()

    const twins = await pairedAgainst(twinned())
    const orphaned = twins.value.standings.find(
      (entry) => entry.at.left.key === 'card' && entry.standing.state === 'orphan',
    )

    expect(
      orphaned?.standing.state === 'orphan' ? orphaned.standing.unseparated?.failed : null,
      'two sibling cards are two objects, so neither of them separates the card from the other',
    ).toEqual(['margin'])
    expect(twins.value.edges.filter((edge) => edge.left.key === 'card' && edge.relation === 'equivalent')).toEqual([])
  })
})
