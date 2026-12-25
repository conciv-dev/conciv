import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Hint} from '../../src/hints/hint.js'
import type {Delta} from '../../src/model/check.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import type {Box} from '../../src/model/geometry.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {PageStamp} from '../../src/page/stamps.js'
import type {Tree} from '../../src/model/tree.js'
import type {Typography} from '../../src/model/typography.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a length the design states is taken apart into the terms it is a sum of, and the difference is placed in the term that differs', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const SPACED_BY_TOKEN: Dialect = {
    tokens: [
      {
        name: '--space-2',
        value: '8px',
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

  const NO_STAMPS: readonly PageStamp[] = []

  const TYPE: Typography = {
    family: 'Inter',
    weight: 400,
    size: 16,
    lineHeight: 20,
    letterSpacing: 0,
    capHeight: 12,
    baseline: null,
  }

  const says = (key: string, name: string, box: Box): FomNode => ({
    key,
    fingerprint: null,
    name,
    kind: 'text',
    box,
    text: {content: name, typography: TYPE, case: 'original'},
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
  })

  const PAD = 8

  const GAP = 8

  const row = (box: Box, children: readonly FomNode[]): FomNode => ({
    ...says('0:1', 'Row', box),
    kind: 'frame',
    text: null,
    sizing: {h: 'fixed', v: 'fixed'},
    autoLayout: {
      axis: 'row',
      gap: GAP,
      padding: {top: PAD, right: PAD, bottom: PAD, left: PAD},
      align: 'start',
      justify: 'start',
      wrap: false,
      grow: false,
    },
    children,
  })

  const laid = (key: string, box: Box, children: readonly DomNode[] = []): DomNode => ({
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
    children,
  })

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

  const FIRST: Box = {x: 8, y: 8, w: 40, h: 20}

  const SECOND: Box = {x: 56, y: 8, w: 40, h: 20}

  const STATES_104_BY_36: Box = {x: 0, y: 0, w: 104, h: 36}

  const read = (input: {readonly lays: Box; readonly holds: readonly Box[]}) => {
    const edges = [pairedTo('0:1', '0'), pairedTo('first', '1'), pairedTo('second', '2')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const first = says('first', 'Label', FIRST)
    const second = says('second', 'Blurb', SECOND)
    const root = row(STATES_104_BY_36, [first, second])
    const design: Tree<FomNode> = {root, byKey: {'0:1': root, first, second}}
    const kids = input.holds.map((box, at) => laid(String(at + 1), box))
    const page = laid('0', input.lays, kids)
    const byKey = Object.fromEntries([page, ...kids].map((node) => [node.key, node] as const))
    const column: CssomNode = {key: '0', fingerprint: null, declarations: [], properties: {}, container: null}
    const cssom = {root: column, byKey: {'0': column}}
    const measured: Measured = {
      width: 375,
      interval: {from: 375, to: 375, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: {root: page, byKey},
      cssom,
      stamps: NO_STAMPS,
    }
    const hints = readHints({
      design,
      page: {root: page, byKey},
      cssom,
      mapping,
      dialect: SPACED_BY_TOKEN,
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

  const LENGTH_IN_PROSE = /\d+(\.\d+)?(px|pt|rem|in|cm|mm)/

  const namesALength = (held: readonly (Hint | Delta)[]): readonly string[] =>
    held.flatMap((one) => (LENGTH_IN_PROSE.test(JSON.stringify(one)) ? [JSON.stringify(one)] : []))

  const sized = (deltas: readonly Delta[]): readonly Delta[] =>
    deltas.filter((delta) => delta.hint.kind === 'reach' || delta.hint.kind === 'square')

  it('places the difference in the node\u2019s own padding when that is the term that differs, and answers the padding in the name the project states', () => {
    const built = read({lays: {x: 0, y: 0, w: 120, h: 36}, holds: [FIRST, SECOND]})

    expect(
      built.hints.filter((hint) => hint.kind === 'reach' || hint.kind === 'square'),
      'a width the design fixes that its padding and its children reach is answered with that padding, and the width itself is never handed over',
    ).toMatchObject([
      {kind: 'reach', axis: 'width', pads: {names: 'stated', amount: {token: '--space-2', as: 'var(--space-2)'}}},
    ])
    expect(sized(built.deltas)).toMatchObject([{honoured: 'violated'}])
    expect(
      sized(built.deltas)[0]?.observed,
      'every child and gap agrees, the padding at the right does not, so the reading names that padding and no length',
    ).toBe(
      'this 2-child node takes its length from the padding at each end, those children and the gaps between them: the padding at its left agrees with the design; child 1 of 2, Label, agrees with the design; child 2 of 2, Blurb, agrees with the design; the gaps between its children agrees with the design; the padding at its right is longer than the design states, so the length to change is this node\u2019s own padding or gaps, which the project names, and never a length written at the node',
    )
  })

  it('hands the departure to the child it belongs to when every term the node owns agrees, and stops calling the node itself wrong', () => {
    const built = read({lays: {x: 0, y: 0, w: 120, h: 36}, holds: [FIRST, {x: 56, y: 8, w: 56, h: 20}]})

    const answered = sized(built.deltas)
    expect(
      answered.map((delta) => delta.honoured),
      'a node whose every own term agrees with the design is not the node that is wrong, so it is not reported as violated there',
    ).toEqual(['advisory'])
    expect(answered[0]?.observed).toContain('child 2 of 2, Blurb, is longer than the design states')
    expect(answered[0]?.observed).toContain(
      'so the departure belongs at that child and not here: every term this node owns agrees with the design, and the same decomposition applies again at the child',
    )
  })

  it('says so when the terms do not sum to the length that side lays out, rather than rounding the remainder away', () => {
    const built = read({
      lays: {x: 0, y: 0, w: 120, h: 36},
      holds: [
        {x: 8, y: 8, w: 100, h: 20},
        {x: 20, y: 8, w: 20, h: 20},
      ],
    })

    expect(
      sized(built.deltas)[0]?.observed,
      'a page that lays one child inside the span of another states a sum the terms do not close, which is a finding of its own',
    ).toContain(
      'on the page side those terms do not sum to the length that side lays out, so something contributes there that this reader does not read and the attribution below is partial',
    )
  })

  it('names no width and no height in any branch, in a hint or in a delta', () => {
    const branches = [
      read({lays: {x: 0, y: 0, w: 120, h: 36}, holds: [FIRST, SECOND]}),
      read({lays: {x: 0, y: 0, w: 120, h: 36}, holds: [FIRST, {x: 56, y: 8, w: 56, h: 20}]}),
      read({
        lays: {x: 0, y: 0, w: 120, h: 36},
        holds: [
          {x: 8, y: 8, w: 100, h: 20},
          {x: 20, y: 8, w: 20, h: 20},
        ],
      }),
      read({lays: {x: 0, y: 0, w: 120, h: 48}, holds: []}),
      read({lays: {x: 0, y: 0, w: 104, h: 36}, holds: [FIRST, SECOND]}),
    ]

    for (const branch of branches) {
      expect(namesALength(branch.hints), 'no hint states a length a reader could transcribe').toEqual([])
      expect(
        namesALength(branch.deltas),
        'and neither does the answer beside it: the checker knows the two lengths and hands over neither',
      ).toEqual([])
    }
  })
})
