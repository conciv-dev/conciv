import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {FomPaint} from '../../src/model/paint.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {NO_DIALECT} from '../../src/pairing/tolerances.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a pixel the design states a paint for, which the page element does not paint itself', () => {
  const REGION: Region = {model: 'fom', key: 'panel'}

  const SURFACE: readonly FomPaint[] = [{layer: 'solid', color: {r: 17, g: 17, b: 17, a: 1, token: null}}]

  const NO_STAMPS: readonly PageStamp[] = []

  const designed = (fills: readonly FomPaint[]) => {
    const frame: FomNode = {
      key: 'panel',
      fingerprint: null,
      name: 'Panel',
      kind: 'frame',
      box: {x: 0, y: 0, w: 600, h: 72},
      text: null,
      fills,
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      variants: {},
      clips: null,
      radius: null,
      children: [],
    }
    return {root: frame, byKey: {panel: frame}}
  }

  const inner: DomNode = {
    key: '1',
    fingerprint: null,
    tag: 'div',
    box: {x: 0, y: 0, w: 600, h: 72},
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  }

  const outer: DomNode = {...inner, key: '0', children: [inner]}

  const page = {root: outer, byKey: {'0': outer, '1': inner}}

  const styled = (outerPaint: string | null, innerPaint: string | null) => {
    const style = (key: string, paint: string | null): CssomNode => ({
      key,
      fingerprint: null,
      declarations: [],
      properties: paint === null ? {} : {'background-color': paint},
      container: null,
    })
    const above = style('0', outerPaint)
    return {root: above, byKey: {'0': above, '1': style('1', innerPaint)}}
  }

  const pairedTo = (fom: string, dom: string): Edge => ({
    kind: 'fom-dom',
    left: {model: 'fom', key: fom},
    right: {model: 'dom', key: dom},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    pinned: false,
    moved: null,
  })

  const standing = (edge: Edge): StandingEntry => ({
    at: edgeStanding(edge),
    standing: {state: 'matched', edge, runs: 2},
  })

  const read = (input: {readonly outerPaint: string | null; readonly innerPaint: string | null}) => {
    const edges = [pairedTo('panel', '1')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const design = designed(SURFACE)
    const cssom = styled(input.outerPaint, input.innerPaint)
    const measured: Measured = {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: page,
      cssom,
      stamps: NO_STAMPS,
    }
    const hints = readHints({
      design,
      page,
      cssom,
      mapping,
      dialect: NO_DIALECT,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    const stated = readStated({design, page: measured, mapping})
    const deltas = deltaMachine(
      {
        hash: 'one',
        agreements: scoreAgreements(stated),
        design,
        stated,
        hints,
        observed: [measured],
        pairs: edges,
        standings: edges.map(standing),
        region: REGION,
      },
      null,
    ).deltas
    const mine = (kind: string): boolean => kind === 'painted-by'
    return {hints: hints.filter((hint) => mine(hint.kind)), deltas: deltas.filter((delta) => mine(delta.hint.kind))}
  }

  it('names the element above that paints it instead, and how far above that element sits', () => {
    const built = read({outerPaint: 'rgb(17, 17, 17)', innerPaint: 'rgba(0, 0, 0, 0)'})

    expect(built.hints).toMatchObject([
      {
        kind: 'painted-by',
        target: {model: 'dom', key: '1'},
        design: {model: 'fom', key: 'panel'},
        parent: {model: 'dom', key: '0'},
        layer: 1,
      },
    ])
    expect(
      built.deltas,
      'the hint only fires where something above DOES paint the pixel, so the surface renders and the attribution is advice rather than a departure',
    ).toMatchObject([{honoured: 'advisory', pair: {left: {key: 'panel'}}}])
  })

  it('says nothing where the element paints the surface itself, which the paint reader answers for', () => {
    const built = read({outerPaint: 'rgb(17, 17, 17)', innerPaint: 'rgb(17, 17, 17)'})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('says nothing where nothing above paints either, rather than attributing the pixel to an element that paints none of it', () => {
    const built = read({outerPaint: 'rgba(0, 0, 0, 0)', innerPaint: 'rgba(0, 0, 0, 0)'})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('says nothing where the page states no background to read, rather than claiming a paint it did not measure', () => {
    const built = read({outerPaint: 'rgb(17, 17, 17)', innerPaint: null})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])

    const unreadable = read({outerPaint: 'rgb(17, 17, 17)', innerPaint: 'color(rec2020 0.5 0.2 0.1)'})

    expect(
      unreadable.hints,
      'a background the reader cannot read is not a background it paints none of, so the pixel is left unattributed',
    ).toEqual([])
    expect(unreadable.deltas).toEqual([])
  })
})
