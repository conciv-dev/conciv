import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import type {Box, Corners} from '../../src/model/geometry.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {AutoLayout, CssomNode, DomNode, FomNode, FomSizing, Measured} from '../../src/model/nodes.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('the floor a length is read at follows what the two sides of it are', () => {
  const REGION: Region = {model: 'fom', key: 'card'}

  const NAMES_NO_TOKEN: Dialect = {
    tokens: [],
    utilities: [],
    scale: null,
    authored: () => null,
    containerQueries: false,
  }

  const NO_STAMPS: readonly PageStamp[] = []

  const CARD: Box = {x: 0, y: 0, w: 248, h: 100}

  const STATES_TWELVE = 12

  const RESOLVES_TO_FOURTEEN = '14px'

  const ONE_PIXEL_WIDER = 249

  const FIXED: FomSizing = {h: 'fixed', v: 'fixed'}

  const STATES_TEN = 10

  const TWO_PIXELS_MORE = 12

  type States = {
    readonly radius: Corners | null
    readonly sizing: FomSizing | null
    readonly layout: AutoLayout | null
  }

  const NOTHING_STATED: States = {radius: null, sizing: null, layout: null}

  const ACROSS: AutoLayout = {
    axis: 'row',
    gap: null,
    padding: {top: null, right: null, bottom: null, left: STATES_TEN},
    align: 'stretch',
    justify: 'start',
    wrap: false,
    grow: false,
  }

  const evenly = (px: number): Corners => ({
    'top-left': px,
    'top-right': px,
    'bottom-right': px,
    'bottom-left': px,
  })

  const drawn = (states: States): FomNode => ({
    key: 'card',
    fingerprint: null,
    name: 'Card',
    kind: 'frame',
    box: CARD,
    text: null,
    fills: [],
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: states.layout,
    reflow: null,
    sizing: states.sizing,
    constraints: null,
    variables: {},
    variants: {},
    clips: null,
    radius: states.radius,
    children: [],
  })

  const laidOut = (key: string, box: Box): DomNode => ({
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

  const styled = (key: string, properties: Readonly<Record<string, string>>): CssomNode => ({
    key,
    fingerprint: null,
    declarations: Object.entries(properties).map(([property, value], order) => ({
      property,
      value,
      authored: value,
      specificity: [0, 1, 0] as const,
      order,
    })),
    properties,
    container: null,
  })

  const pairedTo: Edge = {
    kind: 'fom-dom',
    left: {model: 'fom', key: 'card'},
    right: {model: 'dom', key: '0'},
    relation: 'equivalent',
    reason: {by: 'vote', ballots: []},
    confidence: 0.9,
    margin: 0.5,
    pinned: false,
    moved: null,
  }

  const standing = (edge: Edge): StandingEntry => ({
    at: edgeStanding(edge),
    standing: {state: 'matched', edge, runs: 2},
  })

  const read = (
    states: States,
    lays: {readonly root: DomNode; readonly properties: Readonly<Record<string, string>>},
  ) => {
    const edges = [pairedTo]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const card = drawn(states)
    const design = {root: card, byKey: {card}}
    const nodes = [lays.root, ...lays.root.children]
    const page = {root: lays.root, byKey: Object.fromEntries(nodes.map((node) => [node.key, node] as const))}
    const cssom = {
      root: styled('0', lays.properties),
      byKey: Object.fromEntries(
        nodes.map((node) => [node.key, styled(node.key, node.key === '0' ? lays.properties : {})] as const),
      ),
    }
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
      dialect: NAMES_NO_TOKEN,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    const stated = readStated({design, page: measured, mapping})
    const {deltas} = deltaMachine(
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
    )
    return {hints, deltas}
  }

  it('reports a corner the design states at 12 where the page resolves its own token to 14, because two numbers a person typed agree only when they are the same number', () => {
    const rounded = read(
      {...NOTHING_STATED, radius: evenly(STATES_TWELVE)},
      {root: laidOut('0', CARD), properties: {'border-radius': RESOLVES_TO_FOURTEEN}},
    )

    expect(
      rounded.hints,
      'the project names no radius token, so the statement is carried as an escape naming no term on either side',
    ).toMatchObject([
      {
        kind: 'escape',
        property: 'border-radius',
        states: {authored: 'nothing-nameable'},
        built: {authored: 'nothing-nameable'},
      },
    ])
    expect(
      rounded.deltas,
      'and the two pixels between them depart, where the floor a measured pair is read at would have called them the same corner',
    ).toMatchObject([{honoured: 'violated', observed: RESOLVES_TO_FOURTEEN}])
  })

  it('says nothing of a box the design draws at 248 and the page lays out at 249, because a measured pair keeps the floor a measurement needs', () => {
    const built = read(
      {...NOTHING_STATED, sizing: FIXED},
      {root: laidOut('0', {...CARD, w: ONE_PIXEL_WIDER}), properties: {}},
    )

    expect(built.hints, 'one pixel of layout is inside what a measurement can tell').toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('reports the two pixels of padding the page declares and says nothing of the same two its boxes imply, because the reader knows which of the two it read', () => {
    const inside = laidOut('0/0', {x: TWO_PIXELS_MORE, y: 0, w: 200, h: 100})
    const holding = {...laidOut('0', CARD), children: [inside]}
    const padded = (properties: Readonly<Record<string, string>>) =>
      read({...NOTHING_STATED, layout: ACROSS}, {root: holding, properties}).hints.filter(
        (hint) => 'property' in hint && hint.property === 'padding-left',
      )

    expect(
      padded({'padding-left': `${String(TWO_PIXELS_MORE)}px`}),
      'a declared 12px against a stated 10px is two typed numbers that differ',
    ).toMatchObject([{kind: 'escape', property: 'padding-left'}])
    expect(
      padded({}),
      'the page declares nothing, so the same 12px is measured off the box its child sits in and two pixels is inside what a measurement can tell',
    ).toEqual([])
  })
})
