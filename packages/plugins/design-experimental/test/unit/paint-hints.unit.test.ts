import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {FomPaint} from '../../src/model/paint.js'
import type {PageStamp} from '../../src/page/stamps.js'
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
      autoLayout: null,
      sizing: null,
      constraints: null,
      variables: {},
      variants: {},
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
  }) => {
    const edges = [pairedTo('0:1', '0')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const design = designed(input.fills)
    const cssom = styled(input.properties)
    const measured: Measured = {width: 1280, dom: page, cssom, stamps: NO_STAMPS}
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
    const deltas = deltaMachine(
      {
        hash: 'one',
        agreements: readAgreements({design, page: measured, mapping}),
        hints,
        observed: [measured],
        pairs: edges,
        region: REGION,
      },
      null,
    ).deltas
    return {
      hints: hints.filter((hint) => hint.kind === 'paint'),
      deltas: deltas.filter((delta) => delta.hint.kind === 'paint'),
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

  it('says nothing about a region the page paints the colour the design states', () => {
    const built = read({fills: SURFACE, properties: {'background-color': 'rgb(17, 17, 17)'}})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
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
