import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'

describe('a design node against the page element that renders it', () => {
  type Door = 'left unexpanded' | 'expanded'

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

  const BANNER = {x: 80, y: 600, w: 1280, h: 264}
  const BUTTON = {x: 1100, y: 708, w: 204, h: 48}
  const CALL = {x: 144, y: 640, w: 500, h: 96}
  const PAGE_LINK = {x: 1100.1, y: 708, w: 203.81, h: 48}
  const PAGE_LABEL = {x: 1116, y: 720, w: 120, h: 24}

  const CALLED = 'Start your creative journey'

  const graphicDesign = (door: Door): Tree<FomNode> => {
    const ink = framed({key: 'ink', kind: 'vector', box: DESIGN_INK, text: null, children: []})
    const icon = framed({
      key: 'subject',
      kind: 'instance',
      box: ICON,
      text: null,
      children: door === 'expanded' ? [ink] : [],
    })
    const title = framed({key: 'title', kind: 'text', box: TITLE, text: 'Build anything', children: []})
    const body = framed({key: 'body', kind: 'text', box: BODY, text: 'Ship the design as it is drawn', children: []})
    const card = framed({key: 'card', kind: 'frame', box: CARD, text: null, children: [icon, title, body]})
    const held = {card, subject: icon, title, body}
    return {root: card, byKey: door === 'expanded' ? {...held, ink} : held}
  }

  const graphicPage = (): Tree<DomNode> => {
    const paths = [FIRST_PATH, SECOND_PATH, THIRD_PATH].map((box, at) =>
      element({key: PATHS[at] ?? '', tag: 'path', box, text: null, children: []}),
    )
    const svg = element({key: 'renders', tag: 'svg', box: PAGE_ICON, text: null, children: paths})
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
      byKey: {article, renders: svg, heading, paragraph, ...Object.fromEntries(paths.map((path) => [path.key, path]))},
    }
  }

  const bannerDesign = (door: Door): Tree<FomNode> => {
    const inner = framed({key: 'inner', kind: 'text', box: PAGE_LABEL, text: 'Get started', children: []})
    const button = framed({
      key: 'subject',
      kind: 'instance',
      box: BUTTON,
      text: null,
      children: door === 'expanded' ? [inner] : [],
    })
    const glow = framed({key: 'glow', kind: 'vector', box: BANNER, text: null, children: []})
    const call = framed({key: 'call', kind: 'text', box: CALL, text: CALLED, children: []})
    const banner = framed({key: 'banner', kind: 'frame', box: BANNER, text: null, children: [glow, call, button]})
    const held = {banner, glow, call, subject: button}
    return {root: banner, byKey: door === 'expanded' ? {...held, inner} : held}
  }

  const bannerPage = (): Tree<DomNode> => {
    const label = element({key: 'label', tag: 'span', box: PAGE_LABEL, text: 'Get started', children: []})
    const link = element({key: 'renders', tag: 'a', box: PAGE_LINK, text: null, children: [label]})
    const glowDiv = element({key: 'decoration', tag: 'div', box: BANNER, text: null, children: []})
    const call = element({key: 'callText', tag: 'p', box: CALL, text: CALLED, children: []})
    const card = element({key: 'card', tag: 'div', box: BANNER, text: null, children: [glowDiv, call, link]})
    return {root: card, byKey: {card, decoration: glowDiv, callText: call, renders: link, label}}
  }

  type Shape = {
    readonly what: string
    readonly design: (door: Door) => Tree<FomNode>
    readonly page: () => Tree<DomNode>
    readonly decoys: readonly string[]
    readonly carried: readonly string[]
  }

  const SHAPES: readonly Shape[] = [
    {
      what: 'an icon the page draws as an inline svg',
      design: graphicDesign,
      page: graphicPage,
      decoys: PATHS,
      carried: PATHS,
    },
    {
      what: 'a button the page renders as an anchor, with no svg anywhere in the section',
      design: bannerDesign,
      page: bannerPage,
      decoys: ['decoration'],
      carried: [],
    },
  ]

  const paired = async (shape: Shape, door: Door) => {
    const composed = await Effect.runPromise(composedPairing())
    const answer = await Effect.runPromise(
      runPairing({
        kind: 'fom-dom',
        left: shape.design(door),
        right: shape.page(),
        seeds: [],
        previous: null,
        explained: null,
        carried: null,
        pairing: composed.pairing,
        deadline: {ms: 30_000},
        rules: MEASURED_TOLERANCES,
        dialect: NO_DIALECT,
        band: MEASURED_BAND,
        revision: `${shape.decoys.length}-${door.replace(' ', '-')}`,
        keep: CANDIDATES_KEPT,
      }),
    )
    return {
      seated: answer.value.edges.find((edge) => edge.left.key === 'subject' && edge.reason.by === 'vote'),
      ofCarried: answer.value.edges.filter((edge) => shape.carried.includes(edge.right.key)),
    }
  }

  it('seats it on the element that renders it, whatever that element is and however many nodes the design source spent on it', async () => {
    for (const shape of SHAPES) {
      for (const door of ['expanded', 'left unexpanded'] as const) {
        const said = `${shape.what}, which the design source ${door}`
        const {seated, ofCarried} = await paired(shape, door)

        expect(
          seated?.right.key,
          `the element that renders it measures the box the design states, so with ${said} the seat goes there and never to a sibling that renders no part of it`,
        ).toBe('renders')

        const cast = seated?.reason.by === 'vote' ? seated.reason.ballots : []
        const winning = cast.find((ballot) => ballot.candidate.key === 'renders')?.score.total ?? 0
        const scored = (key: string) => cast.find((ballot) => ballot.candidate.key === key)

        expect(
          shape.decoys.filter((decoy) => (scored(decoy)?.score.total ?? 0) >= winning),
          `these render no part of this node, and with ${said} an element at the stated place and size never loses to one of them`,
        ).toEqual([])

        const readsExtent = [...shape.decoys, 'renders'].some((key) =>
          Object.keys(scored(key)?.score.terms ?? {}).includes('extent'),
        )

        expect(
          readsExtent,
          `with ${said}, how many nodes the design spends under this node is ${door === 'expanded' ? 'stated by the design, so extent reads it' : 'a fact about the reader and not about the design, so extent states nothing rather than agreeing with every childless element on the page'}`,
        ).toBe(door === 'expanded')

        expect(
          ofCarried.map((edge) => edge.relation),
          `with ${said} a drawing instruction reaches the mapping only as a part carried under the seat its own svg took`,
        ).not.toContain('equivalent')
      }
    }
  })
})
