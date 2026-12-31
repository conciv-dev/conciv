import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import {testMatchers} from '../utils/matchers.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('no rival and a rival worth nothing are different facts', () => {
  const NOTHING = 0
  const WHOLE_OF_IT = 1
  const page = {x: 0, y: 0, w: 320, h: 400}
  const titleBox = {x: 16, y: 16, w: 200, h: 24}
  const keyed = (nodes: readonly DomNode[]): Readonly<Record<string, DomNode>> =>
    Object.fromEntries(nodes.map((node) => [node.key, node]))
  const pairedAgainst = (input: {readonly design: Tree<FomNode>; readonly observed: Tree<DomNode>}) =>
    Effect.runPromise(
      Effect.gen(function* settle() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: input.design,
          right: input.observed,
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

  it('reads a pair whose only rival is its own ancestor apart from one a rival from another object lost to', async () => {
    const designed = (): Tree<FomNode> => {
      const title = framed({key: 'title', kind: 'text', box: titleBox, text: 'Account Settings', children: []})
      const root = framed({key: 'menu', kind: 'frame', box: page, text: null, children: [title]})
      return {root, byKey: {menu: root, title}}
    }
    const onOneChain = (): Tree<DomNode> => {
      const main = element({key: '/body/main', tag: 'main', box: titleBox, text: 'Account Settings', children: []})
      const body = element({key: '/body', tag: 'body', box: page, text: null, children: [main]})
      return {root: body, byKey: keyed([body, main])}
    }
    const besideASibling = (): Tree<DomNode> => {
      const main = element({key: '/body/main', tag: 'main', box: titleBox, text: 'Account Settings', children: []})
      const aside = element({
        key: '/body/aside',
        tag: 'aside',
        box: {x: 16, y: 320, w: 60, h: 12},
        text: 'All rights reserved',
        children: [],
      })
      const body = element({key: '/body', tag: 'body', box: page, text: null, children: [main, aside]})
      return {root: body, byKey: keyed([body, main, aside])}
    }

    const chained = await pairedAgainst({design: designed(), observed: onOneChain()})
    const alone = chained.value.edges.find((edge) => edge.left.key === 'title')

    expect(alone?.right.key, 'the design node took the element that renders its words').toBe('/body/main')
    expect(
      alone?.separation,
      'and the only other candidate scored for it was the element holding that one, so nothing outside its own chain was ever compared against the seat it took',
    ).toBe('ambiguous')

    const contested = await pairedAgainst({design: designed(), observed: besideASibling()})
    const beat = contested.value.edges.find((edge) => edge.left.key === 'title')

    expect(
      beat?.separation,
      'where the page holds a second element beside it, a candidate from another page object was scored and lost, and that is the separation a margin reports',
    ).toBe('rivalled')
    expect(
      alone?.margin,
      'while the gap it reports reads the whole of it, because the comparison it divides by is a rival it never had',
    ).toBe(WHOLE_OF_IT)
    expect(
      [alone?.margin, beat?.margin].map((margin) => (margin ?? NOTHING) >= MEASURED_BAND.margin),
      'and both seats clear the band the pairing separates on, so the number alone cannot say which of them a rival ever stood against',
    ).toEqual([true, true])
  })

  it('seats nothing on a page holding one element under its root while the design states more nodes than that', async () => {
    const designed = (): Tree<FomNode> => {
      const title = framed({key: 'title', kind: 'text', box: titleBox, text: 'Account Settings', children: []})
      const icon = framed({key: 'icon', kind: 'vector', box: {x: 16, y: 64, w: 24, h: 24}, text: null, children: []})
      const label = framed({
        key: 'label',
        kind: 'text',
        box: {x: 48, y: 64, w: 120, h: 24},
        text: 'log-out',
        children: [],
      })
      const root = framed({key: 'menu', kind: 'frame', box: page, text: null, children: [title, icon, label]})
      return {root, byKey: {menu: root, title, icon, label}}
    }
    const bare = (): Tree<DomNode> => {
      const main = element({key: '/body/main', tag: 'main', box: page, text: null, children: []})
      const body = element({key: '/body', tag: 'body', box: page, text: null, children: [main]})
      return {root: body, byKey: keyed([body, main])}
    }

    const paired = await pairedAgainst({design: designed(), observed: bare()})

    expect(
      paired.value.standings.filter((entry) => entry.standing.state === 'matched'),
      'the component rendered an empty element, so the page carries none of the words the design states and no element outside the one chain it holds was ever scored against a seat: with two elements to price against, nothing the design states is accounted for',
    ).toEqual([])
    expect(
      paired.value.standings.map((entry) => entry.at.left.key).toSorted(),
      'and every design node answers as a node the page does not carry, which is the work a reader is owed',
    ).toEqual(['icon', 'label', 'menu', 'title'])
  })
})
