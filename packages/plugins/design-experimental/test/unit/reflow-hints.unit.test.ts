import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import type {Box} from '../../src/model/geometry.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, FomReflow, Measured} from '../../src/model/nodes.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a stated reflow is read against the arrangement the page lays out', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [],
    utilities: [],
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  }

  const slot = (key: string, box: Box): FomNode => ({
    key,
    fingerprint: null,
    name: key,
    kind: 'text',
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
    variants: {},
    clips: null,
    radius: null,
    children: [],
  })

  const designed = (reflow: FomReflow) => {
    const one = slot('one', {x: 0, y: 0, w: 300, h: 40})
    const other = slot('two', {x: 300, y: 0, w: 300, h: 40})
    const frame: FomNode = {
      key: 'card',
      fingerprint: null,
      name: 'Card',
      kind: 'frame',
      box: {x: 0, y: 0, w: 600, h: 40},
      text: null,
      fills: [],
      stroke: null,
      effects: [],
      opacity: null,
      autoLayout: null,
      reflow,
      sizing: null,
      constraints: null,
      variables: {},
      variants: {},
      clips: null,
      radius: null,
      children: [one, other],
    }
    return {root: frame, byKey: {'0:1': frame, '0:2': one, '0:3': other}}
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

  const built = (input: {readonly width: number; readonly children: readonly [Box, Box]}) => {
    const [one, other] = input.children
    const left = element('1', one)
    const right = element('2', other)
    const root: DomNode = {...element('0', {x: 0, y: 0, w: input.width, h: 80}), children: [left, right]}
    return {root, byKey: {'0': root, '1': left, '2': right}}
  }

  const bare = (key: string): CssomNode => ({key, fingerprint: null, declarations: [], properties: {}, container: null})

  const styled = (properties: Readonly<Record<string, string>>) => {
    const root: CssomNode = {key: '0', fingerprint: null, declarations: [], properties, container: null}
    return {root, byKey: {'0': root, '1': bare('1'), '2': bare('2')}}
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

  const read = (input: {
    readonly reflow: FomReflow
    readonly width: number
    readonly children: readonly [Box, Box]
    readonly properties?: Readonly<Record<string, string>>
  }) => {
    const edges = [pairedTo('0:1', '0'), pairedTo('0:2', '1'), pairedTo('0:3', '2')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const design = designed(input.reflow)
    const page = built({width: input.width, children: input.children})
    const cssom = styled(input.properties ?? {})
    const measured: Measured = {
      width: input.width,
      interval: {from: input.width, to: input.width, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: page,
      cssom,
      stamps: [],
    }
    const stated = readStated({design, page: measured, mapping})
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
      hints: hints.filter((hint) => hint.kind === 'reflow'),
      deltas: deltas.filter((delta) => delta.hint.kind === 'reflow'),
    }
  }

  const SIDE_BY_SIDE: readonly [Box, Box] = [
    {x: 0, y: 0, w: 150, h: 40},
    {x: 150, y: 0, w: 150, h: 40},
  ]

  const ROOMY_SIDE_BY_SIDE: readonly [Box, Box] = [
    {x: 0, y: 0, w: 500, h: 40},
    {x: 500, y: 0, w: 500, h: 40},
  ]

  const ONE_UNDER_THE_OTHER: readonly [Box, Box] = [
    {x: 0, y: 0, w: 300, h: 40},
    {x: 0, y: 40, w: 300, h: 40},
  ]

  it('asks a node with no auto layout of its own for the column its crowded row was stated to become, and scores it violated against the arrangements it could have been', () => {
    const found = read({reflow: {kind: 'stack', minChildWidth: 210}, width: 300, children: SIDE_BY_SIDE})

    expect(found.hints).toMatchObject([
      {
        kind: 'reflow',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        on: 'container',
        holds: 'under-it',
        becomes: 'column',
        arranges: 'row',
        why: expect.stringContaining('under the smallest it states for one'),
      },
    ])
    expect(found.deltas).toMatchObject([{honoured: 'violated', observed: 'row', expectedByChance: 0.25}])
  })

  it('says nothing of a page that already stacks its children at a width no child keeps its minimum at', () => {
    expect(
      read({reflow: {kind: 'stack', minChildWidth: 210}, width: 300, children: ONE_UNDER_THE_OTHER}),
    ).toMatchObject({hints: [], deltas: []})
  })

  it('reads a width where every child still keeps its minimum as unstated rather than as agreement, because the measured width is consistent with the claim and does not establish it', () => {
    const found = read({reflow: {kind: 'wrap', minChildWidth: 169}, width: 1000, children: ROOMY_SIDE_BY_SIDE})

    expect(found.hints).toMatchObject([
      {
        kind: 'reflow',
        holds: 'keeps-it',
        becomes: 'wrap',
        arranges: 'row',
        why: expect.stringContaining('does not establish it'),
      },
    ])
    expect(found.deltas).toMatchObject([{honoured: 'advisory', observed: 'row', expectedByChance: 1}])
  })

  it('takes a stated scroll off the overflow the page states rather than off children wider than the box they sit in', () => {
    const overflowing: readonly [Box, Box] = [
      {x: 0, y: 0, w: 300, h: 40},
      {x: 300, y: 0, w: 300, h: 40},
    ]

    expect(read({reflow: {kind: 'scroll', minChildWidth: 310}, width: 300, children: overflowing})).toMatchObject({
      hints: [{kind: 'reflow', becomes: 'scroll', arranges: 'row'}],
      deltas: [{honoured: 'violated', observed: 'row'}],
    })

    expect(
      read({
        reflow: {kind: 'scroll', minChildWidth: 310},
        width: 300,
        children: overflowing,
        properties: {'overflow-x': 'auto'},
      }),
    ).toMatchObject({hints: [], deltas: []})
  })
})
