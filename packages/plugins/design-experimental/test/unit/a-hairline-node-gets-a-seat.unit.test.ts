import {Effect} from 'effect'
import {element} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import {testMatchers} from '../utils/matchers.js'
import type {Tree} from '../../src/model/tree.js'
import {composedPairing} from '../utils/pairing.js'
import type {DomNode} from '../../src/model/nodes.js'
import {readPlaced} from '../../src/pairing/sides.js'
import {readMcpShapes} from '../../src/figma/mcp-metadata.js'
import {pickShape, readMcpDesign} from '../../src/figma/mcp-fom.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {FIGMA_DESKTOP_DESIGN_SOURCE} from '../../src/figma/mcp-server.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a node the design draws as a hairline', () => {
  it('is read at the extent its source states instead of a rounded zero, so it stands as a candidate and takes the seat of the rule the page draws, while the node whose source states no extent at all stays refused for stating none', async () => {
    const REGION = '1:1'

    const HEADING = '1:2'

    const HAIRLINE = '1:3'

    const STATES_NO_EXTENT = '1:4'

    const STATED_WIDTH = 0.000005099664122099057

    const metadata = [
      `<frame id="${REGION}" name="Statistics 2" x="0" y="0" width="800" height="320">`,
      `<text id="${HEADING}" name="Heading" x="40" y="40" width="320" height="48" />`,
      `<line id="${HAIRLINE}" name="Line 68" x="400" y="40" width="${String(STATED_WIDTH)}" height="140" />`,
      `<line id="${STATES_NO_EXTENT}" name="Line 70" x="600" y="40" width="0" height="140" />`,
      '</frame>',
    ].join('\n')

    const shape = pickShape(readMcpShapes(metadata), REGION)

    if (shape === null) throw new Error(`the metadata holds no ${REGION}`)

    const design = readMcpDesign(shape, {}, {}, FIGMA_DESKTOP_DESIGN_SOURCE)

    const built = (): Tree<DomNode> => {
      const heading = element({
        key: 'heading',
        tag: 'h2',
        box: {x: 40, y: 40, w: 320, h: 48},
        text: null,
        children: [],
      })
      const divider = element({
        key: 'divider',
        tag: 'div',
        box: {x: 400, y: 40, w: 1, h: 140},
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

    expect(
      design.tree.byKey[HAIRLINE]?.box.w,
      'the width the design states is under a pixel and the read keeps it, because a zero written where a measurement was is a fact the design never stated',
    ).toBe(STATED_WIDTH)
    expect(
      design.tree.byKey[STATES_NO_EXTENT]?.box.w,
      'and the node whose source states a plain zero is read as that zero, which is what tells the two apart',
    ).toBe(0)
    expect(
      readPlaced(design.tree)
        .map((sided) => sided.ref.key)
        .toSorted(),
      'so the hairline is one of the nodes a solve has to seat, and the node that states no extent is not',
    ).toEqual([HAIRLINE, HEADING, REGION].toSorted())

    const paired = await Effect.runPromise(
      Effect.gen(function* pair() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: design.tree,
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

    const standing = (key: string) => paired.value.standings.find((entry) => entry.at.left.key === key)?.standing

    expect(
      paired.value.edges.map((edge) => [edge.left.key, edge.right.key]),
      'and it takes the seat of the one-pixel rule the page draws for it, which is what the design asked the page to draw',
    ).toEqual([
      [REGION, 'card'],
      [HEADING, 'heading'],
      [HAIRLINE, 'divider'],
    ])
    expect(standing(HAIRLINE)?.state, 'the hairline stands seated rather than refused').toBe('matched')

    const refused = standing(STATES_NO_EXTENT)

    expect(refused?.state, 'while a node whose source states no extent keeps the refusal it had').toBe('orphan')
    expect(refused?.state === 'orphan' ? refused.why : null, 'and keeps the reason it carried').toBe('zero-area')
  })
})
