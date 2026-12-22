import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {FomPaint} from '../../src/model/paint.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {NO_DIALECT} from '../../src/pairing/tolerances.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a colour the design states is read against the colour the page paints', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [
      {
        name: '--surface',
        value: '#111111',
        scheme: 'any',
        condition: '',
        roles: ['color'],
        source: 'tokens.css',
        from: 'parsed',
      },
      {
        name: '--space-4',
        value: '16px',
        scheme: 'any',
        condition: '',
        roles: ['spacing'],
        source: 'tokens.css',
        from: 'parsed',
      },
    ],
    utilities: [],
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  }

  const SURFACE: readonly FomPaint[] = [{layer: 'solid', color: {r: 17, g: 17, b: 17, a: 1, token: null}}]

  const designed = (fills: readonly FomPaint[]) => {
    const frame: FomNode = {
      key: 'card',
      fingerprint: null,
      name: 'Card',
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
      children: [],
    }
    return {root: frame, byKey: {'0:1': frame}}
  }

  const root: DomNode = {
    key: '0',
    fingerprint: null,
    tag: 'div',
    box: {x: 0, y: 0, w: 600, h: 72},
    text: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  }

  const page = {root, byKey: {'0': root}}

  const styled = (properties: Readonly<Record<string, string>>) => {
    const node: CssomNode = {key: '0', fingerprint: null, declarations: [], properties, container: null}
    return {root: node, byKey: {'0': node}}
  }

  const NO_STAMPS: readonly PageStamp[] = []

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

  const read = (input: {
    readonly fills: readonly FomPaint[]
    readonly properties: Readonly<Record<string, string>>
    readonly dialect?: Dialect
  }) => {
    const edges = [pairedTo('0:1', '0')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const design = designed(input.fills)
    const cssom = styled(input.properties)
    const measured: Measured = {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
      dom: page,
      cssom,
      stamps: NO_STAMPS,
    }
    const hints = readHints({
      design,
      page,
      cssom,
      mapping,
      dialect: input.dialect ?? DIALECT,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    const stated = readStated({design, page: measured, mapping})
    const deltas = deltaMachine(
      {
        hash: 'one',
        agreements: scoreAgreements(stated),
        stated,
        hints,
        observed: [measured],
        pairs: edges,
        region: REGION,
      },
      null,
    ).deltas
    const painted = (kind: string): boolean => kind === 'paint' || kind === 'escape'
    return {
      hints: hints.filter((hint) => painted(hint.kind)),
      deltas: deltas.filter((delta) => painted(delta.hint.kind)),
    }
  }

  it('asks for the colour token the project names where the page paints another colour, and reports it as the difference it is', () => {
    const built = read({fills: SURFACE, properties: {'background-color': 'rgb(255, 255, 255)'}})

    expect(built.hints).toMatchObject([
      {
        kind: 'paint',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        stack: [{layer: 'solid', color: {token: '--surface', as: 'var(--surface)'}}],
      },
    ])
    expect(built.deltas).toMatchObject([
      {honoured: 'violated', observed: 'rgb(255, 255, 255)', pair: {left: {key: '0:1'}}},
    ])
  })

  it('asks in raw colour where the project names no token for the colour the design states, rather than withholding a difference it read', () => {
    const built = read({
      fills: SURFACE,
      properties: {'background-color': 'rgb(255, 255, 255)'},
      dialect: NO_DIALECT,
    })

    expect(built.hints).toMatchObject([
      {
        kind: 'escape',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        property: 'background-color',
        departure: {renders: 'rgb(255, 255, 255)', suspect: 'undecided'},
        why: 'the design states #111111 for background-color and the page renders rgb(255, 255, 255), and the project names no color token within 1 delta E of either, so the two depart and which of them is wrong is not established here',
      },
    ])
    expect(built.deltas).toMatchObject([
      {honoured: 'violated', observed: 'rgb(255, 255, 255)', pair: {left: {key: '0:1'}}},
    ])
  })

  const MISTRANSCRIBED: readonly FomPaint[] = [{layer: 'solid', color: {r: 37, g: 37, b: 37, a: 1, token: null}}]

  const RENDERED = 'oklch(0.145 0 0)'

  const SHADCN: Dialect = {
    tokens: [
      {
        name: '--foreground',
        value: RENDERED,
        scheme: 'any',
        condition: '',
        roles: ['color'],
        source: 'tokens.css',
        from: 'parsed',
      },
    ],
    utilities: [],
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  }

  it('names the colour the page renders and the token the project writes it with, and suspects the design where the design states a colour the project cannot express at all', () => {
    const built = read({fills: MISTRANSCRIBED, properties: {'background-color': RENDERED}, dialect: SHADCN})

    expect(built.hints).toMatchObject([
      {
        kind: 'escape',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        property: 'background-color',
        departure: {renders: RENDERED, suspect: 'design'},
      },
    ])
    const [escaped] = built.hints
    const why = escaped !== undefined && escaped.kind === 'escape' ? escaped.why : ''
    expect(
      why,
      'a departure is between what the design states and what the page renders, so the answer names both',
    ).toContain(RENDERED)
    expect(why, 'the token the page already renders is the remedy to leave in place, so the answer names it').toContain(
      '--foreground',
    )
    expect(
      why,
      'the design states a colour this project cannot express against a page that renders one it can, so the design is the side the answer suspects and the page is not told to chase it',
    ).toContain('the design is the side more likely wrong')
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: RENDERED, pair: {left: {key: '0:1'}}}])
  })

  it('says nothing about a region the page paints the colour the design states, whether or not the project names it', () => {
    const named = read({fills: SURFACE, properties: {'background-color': 'rgb(17, 17, 17)'}})
    const unnamed = read({
      fills: SURFACE,
      properties: {'background-color': 'rgb(17, 17, 17)'},
      dialect: NO_DIALECT,
    })

    expect(unnamed.hints).toEqual([])
    expect(unnamed.deltas).toEqual([])
    expect(named.hints).toEqual([])
    expect(named.deltas).toEqual([])
  })

  it('says nothing where the page has no colour to read, rather than reporting a difference against nothing', () => {
    const built = read({fills: SURFACE, properties: {}})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('says nothing where the page paints a transparent fill, which states no colour', () => {
    const built = read({fills: SURFACE, properties: {'background-color': 'rgba(0, 0, 0, 0)'}})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })
})
