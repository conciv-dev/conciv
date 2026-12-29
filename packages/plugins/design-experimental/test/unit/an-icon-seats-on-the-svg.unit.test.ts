import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'

describe('a design icon against the page that draws it as an inline svg', () => {
  const CARD = {x: 144, y: 268, w: 368, h: 304}
  const ICON = {x: 176, y: 308, w: 32, h: 32}
  const TITLE = {x: 176, y: 364, w: 304, h: 60}
  const BODY = {x: 176, y: 440, w: 304, h: 100}

  const PAGE_CARD = {x: 144, y: 270, w: 367.3, h: 306}
  const PAGE_ICON = {x: 177, y: 311, w: 32, h: 32}
  const PAGE_TITLE = {x: 177, y: 367, w: 301.3, h: 60}
  const PAGE_BODY = {x: 177, y: 443, w: 301.3, h: 100}
  const FIRST_PATH = {x: 181, y: 313.669_403_076_172, w: 24, h: 26.661_193_847_656_3}
  const SECOND_PATH = {x: 181.399_993_896_484, y: 320.333_343_505_859, w: 23.200_012_207_031_3, h: 6.666_656_494_140_63}
  const THIRD_PATH = {x: 193, y: 327, w: 0, h: 13.333_343_505_859_4}

  const DESIGN_INK = {x: 180, y: 310.669, w: 24, h: 26.664}

  const PATHS = ['path0', 'path1', 'path2']

  const EXPANDED = 'the Figma REST API, which states a vector under the instance'

  const COLLAPSED = 'the Figma MCP, which states one childless node for the whole icon'

  const designTree = (spends: 'one node' | 'two nodes'): Tree<FomNode> => {
    const ink = framed({key: 'ink', kind: 'vector', box: DESIGN_INK, text: null, children: []})
    const below = spends === 'two nodes' ? [ink] : []
    const icon = framed({key: 'icon', kind: 'instance', box: ICON, text: null, children: below})
    const title = framed({key: 'title', kind: 'text', box: TITLE, text: 'Build anything', children: []})
    const body = framed({key: 'body', kind: 'text', box: BODY, text: 'Ship the design as it is drawn', children: []})
    const card = framed({key: 'card', kind: 'frame', box: CARD, text: null, children: [icon, title, body]})
    const held = {card, icon, title, body}
    return {root: card, byKey: spends === 'two nodes' ? {...held, ink} : held}
  }

  const pageTree = (): Tree<DomNode> => {
    const paths = [FIRST_PATH, SECOND_PATH, THIRD_PATH].map((box, at) =>
      element({key: PATHS[at] ?? '', tag: 'path', box, text: null, children: []}),
    )
    const svg = element({key: 'svg', tag: 'svg', box: PAGE_ICON, text: null, children: paths})
    const heading = element({key: 'heading', tag: 'h3', box: PAGE_TITLE, text: 'Build anything', children: []})
    const paragraph = element({
      key: 'paragraph',
      tag: 'p',
      box: PAGE_BODY,
      text: 'Ship the design as it is drawn',
      children: [],
    })
    const article = element({
      key: 'article',
      tag: 'div',
      box: PAGE_CARD,
      text: null,
      children: [svg, heading, paragraph],
    })
    return {
      root: article,
      byKey: {article, svg, heading, paragraph, ...Object.fromEntries(paths.map((path) => [path.key, path]))},
    }
  }

  const paired = async (spends: 'one node' | 'two nodes') => {
    const composed = await Effect.runPromise(composedPairing())
    const answer = await Effect.runPromise(
      runPairing({
        kind: 'fom-dom',
        left: designTree(spends),
        right: pageTree(),
        seeds: [],
        previous: null,
        explained: null,
        carried: null,
        pairing: composed.pairing,
        deadline: {ms: 30_000},
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        revision: `icon-${spends.replace(' ', '-')}`,
        keep: CANDIDATES_KEPT,
      }),
    )
    return {
      seated: answer.value.edges.find((edge) => edge.left.key === 'icon' && edge.reason.by === 'vote'),
      ofPaths: answer.value.edges.filter((edge) => PATHS.includes(edge.right.key)),
    }
  }

  it('seats the icon on the svg that draws it however many nodes the design source spends on that icon', async () => {
    for (const [spends, door] of [
      ['two nodes', EXPANDED],
      ['one node', COLLAPSED],
    ] as const) {
      const {seated, ofPaths} = await paired(spends)

      expect(
        seated?.right.key,
        `the svg measures the stated 32x32 at the stated place and its paths are the instructions that draw it, so under ${door} the icon is seated on the svg and never on one of its paths`,
      ).toBe('svg')

      const cast = seated?.reason.by === 'vote' ? seated.reason.ballots : []
      const svg = cast.find((ballot) => ballot.candidate.key === 'svg')

      for (const path of PATHS) {
        const child = cast.find((ballot) => ballot.candidate.key === path)
        if (child === undefined) continue
        expect(
          child.score.total,
          `${path} is one of the svg's own drawing instructions, and under ${door} an element at the stated place and size never loses to its own child`,
        ).toBeLessThan(svg?.score.total ?? 0)
      }

      const overTheGraphic = cast
        .filter((ballot) => [...PATHS, 'svg'].includes(ballot.candidate.key))
        .flatMap((ballot) => Object.keys(ballot.score.terms))

      if (spends === 'one node')
        expect(
          overTheGraphic,
          `${door} left the instance unexpanded, so how many nodes the design spends on this icon is a fact about the reader and not about the design: extent states nothing rather than agreeing with every childless node`,
        ).not.toContain('extent')
      else
        expect(
          overTheGraphic,
          `${door} states the vector under the instance, so the design does say how many nodes it spends on this icon and extent still reads it`,
        ).toContain('extent')

      expect(
        ofPaths.map((edge) => edge.relation),
        `under ${door} a path reaches the mapping only as a part carried under the seat its own svg took`,
      ).not.toContain('equivalent')
    }
  })
})
