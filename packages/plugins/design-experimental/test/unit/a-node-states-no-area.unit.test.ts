import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import {element, framed} from '../utils/nodes.js'
import {testMatchers} from '../utils/matchers.js'
import {composedPairing} from '../utils/pairing.js'
import {readUnpaired} from '../../src/model/mapping.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a design node stated with no area of its own', () => {
  it('stands as refused with that reason beside the nodes the page was paired against, rather than reaching no standing at all', async () => {
    const HAIRLINE = 'rule'

    const design = (): Tree<FomNode> => {
      const heading = framed({
        key: 'heading',
        kind: 'text',
        box: {x: 40, y: 40, w: 320, h: 48},
        text: 'Pick the plan that fits your start-up',
        children: [],
      })
      const hairline = framed({
        key: HAIRLINE,
        kind: 'vector',
        box: {x: 400, y: 40, w: 0, h: 240},
        text: null,
        children: [],
      })
      const root = framed({
        key: 'card',
        kind: 'frame',
        box: {x: 0, y: 0, w: 800, h: 320},
        text: null,
        children: [heading, hairline],
      })
      return {root, byKey: {card: root, heading, [HAIRLINE]: hairline}}
    }

    const built = (): Tree<DomNode> => {
      const heading = element({
        key: 'heading',
        tag: 'h2',
        box: {x: 40, y: 40, w: 320, h: 48},
        text: 'Pick the plan that fits your start-up',
        children: [],
      })
      const divider = element({
        key: 'divider',
        tag: 'div',
        box: {x: 400, y: 40, w: 1, h: 240},
        text: null,
        children: [],
      })
      const root = element({
        key: 'card',
        tag: 'section',
        box: {x: 0, y: 0, w: 800, h: 320},
        text: null,
        children: [heading, divider],
      })
      return {root, byKey: {card: root, heading, divider}}
    }

    const paired = await Effect.runPromise(
      Effect.gen(function* pair() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: design(),
          right: built(),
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

    const standing = paired.value.standings.find((entry) => entry.at.left.key === HAIRLINE)?.standing

    expect(
      paired.value.standings.map((entry) => entry.at.left.key).toSorted(),
      'every node the design states carries a standing, including the one the solve could measure nothing about',
    ).toEqual(Object.keys(design().byKey).toSorted())
    expect(standing?.state, 'a node with no area is refused and not seated on whatever is nearest').toBe('orphan')
    expect(
      standing?.state === 'orphan' ? standing.why : null,
      'and the refusal says the design stated no area rather than naming a contest that never happened',
    ).toBe('zero-area')
    expect(
      readUnpaired(paired.value).map((ref) => ref.key),
      'so the node a page can omit in silence is in the list a caller reads for what paired to nothing',
    ).toContain(HAIRLINE)
    expect(
      paired.value.edges.map((edge) => [edge.left.key, edge.right.key]),
      'and the nodes that do state an area keep the seats they won',
    ).toEqual([
      ['card', 'card'],
      ['heading', 'heading'],
    ])
  })
})
