import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {pairedTo} from '../utils/paired.js'
import {testMatchers} from '../utils/matchers.js'
import {element, framed} from '../utils/nodes.js'
import {composedPairing} from '../utils/pairing.js'
import {edgeStanding} from '../../src/model/mapping.js'
import type {EdgeRelation} from '../../src/model/edge.js'
import {deltaMachine} from '../../src/check/delta-machine.js'
import type {CssomNode, Measured} from '../../src/model/nodes.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a pair nothing separates from a rival', () => {
  const sectionBox = {x: 0, y: 0, w: 400, h: 200}
  const headingBox = {x: 0, y: 0, w: 400, h: 40}
  const cardBox = {x: 0, y: 40, w: 200, h: 160}

  it('stands as a seat the pairing doubts rather than disappearing, where two sibling elements answer one design node with the same box', async () => {
    const designed = () => {
      const heading = framed({key: 'heading', kind: 'text', box: headingBox, text: 'Our team', children: []})
      const card = framed({key: 'card', kind: 'frame', box: cardBox, text: 'Ada Lovelace', children: []})
      const root = framed({key: 'section', kind: 'frame', box: sectionBox, text: null, children: [heading, card]})
      return {root, byKey: {section: root, heading, card}}
    }
    const twinned = () => {
      const inside = [
        element({key: '/body/nav', tag: 'nav', box: {x: 0, y: 0, w: 60, h: 20}, text: 'Home', children: []}),
        element({key: '/body/heading', tag: 'h2', box: headingBox, text: 'Our team', children: []}),
        element({key: '/body/aside', tag: 'aside', box: {x: 300, y: 40, w: 100, h: 160}, text: 'Notes', children: []}),
        element({key: '/body/one', tag: 'div', box: cardBox, text: 'Ada Lovelace', children: []}),
        element({key: '/body/other', tag: 'div', box: cardBox, text: 'Ada Lovelace', children: []}),
      ]
      const body = element({key: '/body', tag: 'body', box: sectionBox, text: null, children: inside})
      return {root: body, byKey: Object.fromEntries([body, ...inside].map((node) => [node.key, node]))}
    }
    const paired = await Effect.runPromise(
      Effect.gen(function* settle() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: designed(),
          right: twinned(),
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
    const seat = paired.value.edges.find((edge) => edge.left.key === 'card')
    const stood = paired.value.standings.find((entry) => entry.at.left.key === 'card')

    expect(
      seat === undefined ? null : ['/body/one', '/body/other'].includes(seat.right.key),
      'the assignment chose one of the twins, and a margin that cannot tell two identical boxes apart is no evidence that choice is wrong, so the seat it took is still there to be read',
    ).toBe(true)
    expect(
      seat?.margin,
      'with the margin it could not separate on recorded on the edge, below the band the pairing settles above',
    ).toBeLessThan(MEASURED_BAND.margin)
    expect(
      stood?.standing.state,
      'and the seat stands tentative, which is how the pairing says it could not separate this pair from a rival',
    ).toBe('tentative')
    expect(
      paired.value.standings.filter((entry) => entry.at.left.key === 'card' && entry.standing.state === 'orphan'),
      'so the design node is no orphan: it is seated and doubted, not refused',
    ).toEqual([])
  })

  it('reaches no verdict through a reader that acts on settled pairs, where the same reading on the same pair settled reports a departure', () => {
    const card = framed({key: 'card', kind: 'frame', box: cardBox, text: null, children: []})
    const design = {root: card, byKey: {card}}
    const styled = (properties: Readonly<Record<string, string>>): CssomNode => ({
      key: '0',
      fingerprint: null,
      declarations: Object.entries(properties).map(([property, value]) => ({
        property,
        value,
        authored: value,
        specificity: [0, 1, 0],
        order: 0,
      })),
      properties,
      container: null,
    })
    const holds = element({key: '0/1', tag: 'div', box: {x: 0, y: 0, w: 200, h: 80}, text: 'Ada', children: []})
    const other = element({key: '0/2', tag: 'div', box: {x: 0, y: 80, w: 200, h: 80}, text: 'Grace', children: []})
    const root = element({key: '0', tag: 'div', box: cardBox, text: null, children: [holds, other]})
    const column = styled({display: 'flex', 'flex-direction': 'column'})
    const observed: Measured = {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: {root, byKey: {'0': root, '0/1': holds, '0/2': other}},
      cssom: {root: column, byKey: {'0': column, '0/1': styled({}), '0/2': styled({})}},
      stamps: [],
    }
    const doubted: EdgeRelation = 'related'
    const saysItIsTheSameNode: EdgeRelation = 'equivalent'
    const read = (margin: number, state: 'matched' | 'tentative') => {
      const pair = {
        ...pairedTo('card', '0'),
        margin,
        relation: state === 'tentative' ? doubted : saysItIsTheSameNode,
      }
      return deltaMachine({
        design,
        stated: {byPage: {}},
        hints: [
          {
            kind: 'flow',
            target: {model: 'dom', key: '0'},
            design: {model: 'fom', key: 'card'},
            axis: 'row',
            wrap: 'none',
            align: 'center',
            justify: 'start',
          },
        ],
        observed: [observed],
        pairs: [pair],
        standings: [{at: edgeStanding(pair), standing: {state, edge: pair, runs: 1}}],
        region: {model: 'fom', key: 'card'},
      }).deltas.map((delta) => [delta.stands, delta.honoured])
    }

    expect(
      read(MEASURED_BAND.margin, 'matched'),
      'a page laid out as a column departs from a design node stating a row, and on a seat the pairing settled the reading is read against that seat and reports it',
    ).toEqual([['confident', 'violated']])
    expect(
      read(0, 'tentative'),
      'while the same reading on a seat the pairing doubts is kept and answers advisory, because every reading taken through a seat nothing separated describes an element the design may not state at all',
    ).toEqual([['tentative', 'advisory']])
  })
})
