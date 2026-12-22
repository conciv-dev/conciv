import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a typography the design states is read against the type the page renders', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [
      {
        name: '--text-sm',
        value: '0.875rem',
        scheme: 'any',
        condition: '',
        roles: ['type'],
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

  const designed = (size: number) => {
    const line: FomNode = {
      key: 'line',
      fingerprint: null,
      name: 'Label',
      kind: 'text',
      box: {x: 16, y: 16, w: 200, h: 40},
      text: {
        content: 'Starter',
        case: 'original',
        typography: {
          family: 'Inter',
          weight: 400,
          size,
          lineHeight: size,
          letterSpacing: 0,
          capHeight: 0,
          baseline: 0,
        },
      },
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
      radius: null,
      children: [],
    }
    const frame: FomNode = {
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
      radius: null,
      children: [line],
    }
    return {root: frame, byKey: {'0:1': frame, '0:2': line}}
  }

  const child: DomNode = {
    key: '1',
    fingerprint: null,
    tag: 'span',
    box: {x: 16, y: 16, w: 200, h: 40},
    text: 'Starter',
    textBoxes: null,
    rendered: 'Starter',
    marks: [],
    role: null,
    label: null,
    children: [],
  }

  const root: DomNode = {
    key: '0',
    fingerprint: null,
    tag: 'div',
    box: {x: 0, y: 0, w: 600, h: 72},
    text: null,
    textBoxes: null,
    rendered: child.text,
    marks: [],
    role: null,
    label: null,
    children: [child],
  }

  const page = {root, byKey: {'0': root, '1': child}}

  const styled = (properties: Readonly<Record<string, string>>) => {
    const bare: CssomNode = {key: '0', fingerprint: null, declarations: [], properties: {}, container: null}
    const span: CssomNode = {key: '1', fingerprint: null, declarations: [], properties, container: null}
    return {root: bare, byKey: {'0': bare, '1': span}}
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

  const read = (input: {readonly size: number; readonly properties: Readonly<Record<string, string>>}) => {
    const edges = [pairedTo('0:1', '0'), pairedTo('0:2', '1')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const design = designed(input.size)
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
    return {
      hints: hints.filter((hint) => hint.kind === 'type'),
      deltas: deltas.filter((delta) => delta.hint.kind === 'type'),
    }
  }

  it('asks for the type step the project names, rather than the pixel size, where the page renders text at another size, and reports it as the difference it is', () => {
    const built = read({size: 14, properties: {'font-size': '24px'}})

    expect(built.hints).toMatchObject([
      {
        kind: 'type',
        target: {model: 'dom', key: '1'},
        design: {model: 'fom', key: '0:2'},
        token: {token: '--text-sm', as: 'var(--text-sm)'},
        measure: null,
        lines: null,
        trim: null,
      },
    ])
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: '24px', pair: {left: {key: '0:2'}}}])
  })

  it('says nothing about a text the page renders at the size the design states', () => {
    const built = read({size: 14, properties: {'font-size': '14px'}})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('says nothing where the page has no type to read, rather than reporting a difference against nothing', () => {
    const built = read({size: 14, properties: {}})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })
})
