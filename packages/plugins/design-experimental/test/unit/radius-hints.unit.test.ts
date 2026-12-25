import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import {RadiusSchema} from '../../src/hints/radius.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import type {Corners} from '../../src/model/geometry.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a corner radius the design states is read against the corners the page rounds', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [
      {
        name: '--radius-lg',
        value: '12px',
        scheme: 'any',
        condition: '',
        roles: ['radius'],
        source: 'tokens.css',
        from: 'parsed',
      },
      {
        name: '--radius-sm',
        value: '4px',
        scheme: 'any',
        condition: '',
        roles: ['radius'],
        source: 'tokens.css',
        from: 'parsed',
      },
    ],
    utilities: [],
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  }

  const NO_STAMPS: readonly PageStamp[] = []

  const squared = (radius: Corners | null): FomNode => ({
    key: 'card',
    fingerprint: null,
    name: 'Card',
    kind: 'frame',
    box: {x: 0, y: 0, w: 600, h: 72},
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
    variants: {},
    clips: null,
    radius,
    children: [],
  })

  const designed = (radius: Corners | null) => {
    const card = squared(radius)
    return {root: card, byKey: {'0:1': card}}
  }

  const root: DomNode = {
    key: '0',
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

  const page = {root, byKey: {'0': root}}

  const styled = (properties: Readonly<Record<string, string>>) => {
    const card: CssomNode = {key: '0', fingerprint: null, declarations: [], properties, container: null}
    return {root: card, byKey: {'0': card}}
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

  const read = (input: {readonly radius: Corners | null; readonly properties: Readonly<Record<string, string>>}) => {
    const edges = [pairedTo('0:1', '0')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const design = designed(input.radius)
    const cssom = styled(input.properties)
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
      dialect: DIALECT,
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
    return {
      hints: hints.filter((hint) => hint.kind === 'radius' || hint.kind === 'escape'),
      deltas: deltas.filter((delta) => delta.hint.kind === 'radius'),
    }
  }

  const EVERY_CORNER_AT_12: Corners = {'top-left': 12, 'top-right': 12, 'bottom-right': 12, 'bottom-left': 12}

  it('says nothing about a card the page rounds by the radius the design states', () => {
    const built = read({radius: EVERY_CORNER_AT_12, properties: {'border-radius': '12px'}})

    expect(built.hints, 'a page that rounds its corners as the design states them departs nowhere').toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('asks for the radius token the project names where the page rounds every corner by another amount, as one statement about every corner', () => {
    const built = read({radius: EVERY_CORNER_AT_12, properties: {'border-radius': '24px'}})

    expect(built.hints).toMatchObject([
      {
        kind: 'radius',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        corners: {token: '--radius-lg', as: 'var(--radius-lg)'},
      },
    ])
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: '24px'}])

    const longhand = read({
      radius: EVERY_CORNER_AT_12,
      properties: {'border-radius': '12px', 'border-top-left-radius': '24px'},
    })
    expect(longhand.hints, 'a corner the page rounds on its own longhand is read there').toMatchObject([
      {kind: 'radius', corners: {token: '--radius-lg', as: 'var(--radius-lg)'}},
    ])
    expect(longhand.deltas, 'the worst of the corners speaks for the node').toMatchObject([
      {honoured: 'violated', observed: '24px'},
    ])
  })

  it('states the corners one by one only where the design rounds them by different amounts', () => {
    const built = read({
      radius: {'top-left': 12, 'top-right': 12, 'bottom-right': 4, 'bottom-left': 4},
      properties: {'border-radius': '24px'},
    })

    expect(built.hints).toMatchObject([
      {
        kind: 'radius',
        corners: [
          {corner: 'top-left', radius: {token: '--radius-lg'}},
          {corner: 'top-right', radius: {token: '--radius-lg'}},
          {corner: 'bottom-right', radius: {token: '--radius-sm'}},
          {corner: 'bottom-left', radius: {token: '--radius-sm'}},
        ],
      },
    ])
    expect(built.deltas).toMatchObject([{honoured: 'violated'}])
  })

  it('refuses a statement that names every corner with one and the same amount, because that is one statement and not four findings', () => {
    const said = {
      kind: 'radius',
      target: {model: 'dom', key: '0'},
      design: {model: 'fom', key: '0:1'},
      corners: [
        {corner: 'top-left', radius: {token: '--radius-lg', as: 'var(--radius-lg)'}},
        {corner: 'top-right', radius: {token: '--radius-lg', as: 'var(--radius-lg)'}},
        {corner: 'bottom-right', radius: {token: '--radius-lg', as: 'var(--radius-lg)'}},
        {corner: 'bottom-left', radius: {token: '--radius-lg', as: 'var(--radius-lg)'}},
      ],
    }
    expect(RadiusSchema.safeParse(said).success).toBe(false)
    expect(RadiusSchema.safeParse({...said, corners: said.corners.slice(0, 3)}).success).toBe(true)
  })

  it('states a corner no token names through the escape beside it, saying that neither side authored a step rather than naming the pixel the design rounds by', () => {
    const built = read({
      radius: {'top-left': 7, 'top-right': 7, 'bottom-right': 7, 'bottom-left': 7},
      properties: {'border-radius': '24px'},
    })

    expect(built.hints).toMatchObject([
      {
        kind: 'escape',
        property: 'border-radius',
        states: {authored: 'nothing-nameable'},
        built: {authored: 'nothing-nameable'},
        departure: null,
      },
    ])
    expect(built.deltas).toEqual([])
  })

  it('leaves a corner nothing states unscored rather than reading it as a sharp corner', () => {
    const built = read({
      radius: {'top-left': 12, 'top-right': null, 'bottom-right': null, 'bottom-left': null},
      properties: {'border-radius': '24px'},
    })

    expect(built.hints).toMatchObject([
      {kind: 'radius', corners: [{corner: 'top-left', radius: {token: '--radius-lg'}}]},
    ])
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: '24px'}])
  })

  it('says nothing where the page rounds nothing it can read as one length, rather than reporting a difference against nothing', () => {
    const unread = read({radius: EVERY_CORNER_AT_12, properties: {}})
    expect(unread.hints, 'a page that says nothing about its corners is compared against nothing').toEqual([])
    expect(unread.deltas).toEqual([])

    const elliptical = read({radius: EVERY_CORNER_AT_12, properties: {'border-radius': '24px / 48px'}})
    expect(
      elliptical.hints,
      'two radii to a corner are not one length, and the reader says so by saying nothing',
    ).toEqual([])
    expect(elliptical.deltas).toEqual([])
  })
})
