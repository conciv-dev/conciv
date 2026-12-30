import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import type {Box} from '../../src/model/geometry.js'
import {mappedTo, pairedTo} from '../utils/paired.js'
import type {Region} from '../../src/tools/schemas.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {readScored} from '../../src/tools/standings.js'
import {readHints} from '../../src/hints/hint-reader.js'
import {readDeltas} from '../../src/check/read-deltas.js'
import {CheckScorer} from '../../src/services/check-scorer.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {checkScorerLayer, readSuspect} from '../../src/check/check-scorer.js'
import {COVER_ANCHOR, COVER_JOINED, type Edge} from '../../src/model/edge.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'

describe('a design edge that runs past its frame is read against the page that was built from it', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [],
    utilities: [],
    scale: null,
    authored: () => null,
    containerQueries: false,
  }

  const FRAME: Box = {x: 0, y: 0, w: 600, h: 400}

  const slot = (key: string, box: Box): FomNode => ({
    key,
    fingerprint: null,
    name: key,
    kind: 'vector',
    box,
    text: null,
    fills: [],
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: null,
    reflow: null,
    sizing: null,
    constraints: null,
    variables: {},
    ink: null,
    variants: {},
    clips: false,
    radius: null,
    children: [],
  })

  const WRAPPER: Box = {x: 100, y: 40, w: 200, h: 200}

  const designed = (input: {readonly box: Box; readonly wrapper: boolean | null | 'none'}): Tree<FomNode> => {
    const banner = slot('banner', input.box)
    if (input.wrapper === 'none') {
      const frame: FomNode = {...slot('frame', FRAME), kind: 'frame', clips: true, children: [banner]}
      return {root: frame, byKey: {'0:1': frame, '0:2': banner}}
    }
    const holder: FomNode = {...slot('holder', WRAPPER), kind: 'group', clips: input.wrapper, children: [banner]}
    const frame: FomNode = {...slot('frame', FRAME), kind: 'frame', clips: true, children: [holder]}
    return {root: frame, byKey: {'0:1': frame, '0:3': holder, '0:2': banner}}
  }

  const element = (key: string, box: Box): DomNode => ({
    key,
    fingerprint: null,
    tag: 'div',
    box,
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  })

  const laidOut = (input: {readonly box: Box; readonly wrapped: boolean}): Tree<DomNode> => {
    const banner = element('1', input.box)
    if (!input.wrapped) {
      const root: DomNode = {...element('0', FRAME), children: [banner]}
      return {root, byKey: {'0': root, '1': banner}}
    }
    const holder: DomNode = {...element('2', WRAPPER), children: [banner]}
    const root: DomNode = {...element('0', FRAME), children: [holder]}
    return {root, byKey: {'0': root, '2': holder, '1': banner}}
  }

  const styled = () => {
    const bare = (key: string): CssomNode => ({
      key,
      fingerprint: null,
      declarations: [],
      properties: {},
      container: null,
    })
    const root = bare('0')
    return {root, byKey: {'0': root, '1': bare('1'), '2': bare('2')}}
  }

  const NO_STAMPS: readonly PageStamp[] = []

  const read = (input: {readonly design: Box; readonly page: Box; readonly wrapper?: boolean | null | 'none'}) => {
    const wrapper = input.wrapper === undefined ? 'none' : input.wrapper
    const edges =
      wrapper === 'none'
        ? [pairedTo('0:1', '0'), pairedTo('0:2', '1')]
        : [pairedTo('0:1', '0'), pairedTo('0:3', '2'), pairedTo('0:2', '1')]
    const mapping = mappedTo(edges)
    const design = designed({box: input.design, wrapper})
    const page = laidOut({box: input.page, wrapped: wrapper !== 'none'})
    const cssom = styled()
    const measured: Measured = {
      width: 600,
      interval: {from: 600, to: 600, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: page,
      cssom,
      stamps: NO_STAMPS,
    }
    const {hints} = readHints({
      design,
      page,
      cssom,
      mapping,
      dialect: DIALECT,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    const deltas = readDeltas({design, hints, mapping, page: measured, region: REGION})
    return {
      mapping,
      hints: hints.filter((hint) => hint.kind === 'bleed'),
      deltas: deltas.filter((delta) => delta.hint.kind === 'bleed'),
    }
  }

  const RUNS_PAST: Box = {x: -24, y: 40, w: 648, h: 200}

  const INSIDE: Box = {x: 24, y: 40, w: 552, h: 200}

  it('says which sides the design runs past its frame on, and reports the page that pulled the edge back inside as the departure it is', () => {
    const built = read({design: RUNS_PAST, page: INSIDE})

    expect(built.hints).toMatchObject([
      {
        kind: 'bleed',
        target: {model: 'dom', key: '1'},
        design: {model: 'fom', key: '0:2'},
        frame: {model: 'dom', key: '0'},
        edge: 'inline',
        to: 'viewport',
        why: 'the design runs past the right and the left of the root frame it sits in, by a measure this finding does not repeat',
      },
    ])
    expect(built.deltas).toMatchObject([
      {honoured: 'violated', observed: 'inside the box it is laid out in', pair: {left: {key: '0:2'}}},
    ])
    expect(built.hints.map(readSuspect)).toEqual(['design'])

    expect(read({design: RUNS_PAST, page: RUNS_PAST}).deltas).toMatchObject([
      {honoured: 'honoured', observed: '24px past the right and 24px past the left'},
    ])

    const page = {...WRAPPER, w: 15}
    const {mapping, deltas} = read({design: {...page, h: 336}, page, wrapper: true})
    expect(deltas).toMatchObject([
      {
        honoured: 'violated',
        hint: {
          edge: 'block',
          to: 'container',
          why: 'the design runs past the bottom of the frame it sits in, by a measure this finding does not repeat',
        },
      },
    ])
    expect(deltas.map(({hint}) => readSuspect(hint))).toEqual(['design'])
    const scorer = Effect.runSync(Effect.provide(CheckScorer, checkScorerLayer))
    expect(scorer.verdict(readScored({mapping, complete: true, readings: 1, deltas}))).toBe('disputed')
  })

  it('says nothing of a design whose every edge sits inside its frame, however far past its own frame the page runs', () => {
    expect(read({design: INSIDE, page: RUNS_PAST}).hints).toEqual([])
  })

  const PAST_A_WRAPPER: Box = {x: 80, y: 60, w: 260, h: 100}

  it('says nothing of an edge past a parent that clips nothing, because the frame that bounds it is the one above', () => {
    expect(read({design: PAST_A_WRAPPER, page: PAST_A_WRAPPER, wrapper: false}).hints).toEqual([])
  })

  it('says nothing where it cannot tell whether the parent clips, rather than measuring against the frame above it', () => {
    expect(read({design: RUNS_PAST, page: INSIDE, wrapper: null}).hints).toEqual([])
  })

  const carriedFrom = (input: {readonly fom: string; readonly dom: string; readonly anchor: string}): Edge => ({
    ...pairedTo(input.fom, input.dom),
    relation: 'contains',
    reason: {by: 'carried', from: {model: 'dom', key: input.anchor}},
    cover: {id: `fom:${input.fom}`, level: COVER_JOINED},
  })

  const anchoredOn = (fom: string, dom: string): Edge => ({
    ...pairedTo(fom, dom),
    relation: 'contains',
    cover: {id: `fom:${fom}`, level: COVER_ANCHOR},
  })

  it('reads the design edge against the page box the pairing voted for, however many boxes the cover carried onto it and whichever of them the edges end with', () => {
    const banner = slot('banner', RUNS_PAST)
    const inside = element('3', INSIDE)
    const frame: FomNode = {...slot('frame', FRAME), kind: 'frame', clips: true, children: [banner]}
    const design: Tree<FomNode> = {root: frame, byKey: {'0:1': frame, '0:2': banner}}
    const bleeding = element('1', RUNS_PAST)
    const root: DomNode = {...element('0', FRAME), children: [bleeding, inside]}
    const page: Tree<DomNode> = {root, byKey: {'0': root, '1': bleeding, '3': inside}}
    const cssom = styled()
    const edges = [anchoredOn('0:1', '0'), anchoredOn('0:2', '1'), carriedFrom({fom: '0:2', dom: '3', anchor: '1'})]
    const mapping = mappedTo(edges)
    const {hints} = readHints({
      design,
      page,
      cssom: {root: cssom.root, byKey: {...cssom.byKey, '3': cssom.byKey['1'] ?? cssom.root}},
      mapping,
      dialect: DIALECT,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })

    expect(hints.filter((hint) => hint.kind === 'bleed')).toMatchObject([
      {kind: 'bleed', target: {model: 'dom', key: '1'}, design: {model: 'fom', key: '0:2'}, edge: 'inline'},
    ])
  })
})
