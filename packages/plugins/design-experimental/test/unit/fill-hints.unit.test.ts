import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import type {Box} from '../../src/model/geometry.js'
import {mappedTo, pairedTo} from '../utils/paired.js'
import type {Region} from '../../src/tools/schemas.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {readHints} from '../../src/hints/hint-reader.js'
import {readDeltas} from '../../src/check/read-deltas.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {AutoLayout, CssomNode, DomNode, FomNode, FomSizing, Measured} from '../../src/model/nodes.js'

describe('a share the design states for a child of an auto layout, read against the share the page built', () => {
  const REGION: Region = {model: 'fom', key: 'row'}

  const DIALECT: Dialect = {
    tokens: [],
    utilities: [],
    scale: null,
    authored: () => null,
    containerQueries: false,
  }

  const NO_STAMPS: readonly PageStamp[] = []

  const ACROSS_THE_ROW: AutoLayout = {
    axis: 'row',
    gap: null,
    padding: null,
    align: 'start',
    justify: 'start',
    wrap: false,
    grow: false,
  }

  const FILLS: FomSizing = {h: 'fill', v: 'fixed'}

  const HUGS: FomSizing = {h: 'hug', v: 'fixed'}

  const ROW: Box = {x: 0, y: 0, w: 1000, h: 100}

  const drawn = (input: {readonly key: string; readonly box: Box; readonly sizing: FomSizing | null}): FomNode => ({
    key: input.key,
    fingerprint: null,
    name: input.key,
    kind: 'frame',
    box: input.box,
    text: null,
    fills: [],
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: null,
    reflow: null,
    sizing: input.sizing,
    constraints: null,
    variables: {},
    ink: null,
    variants: {},
    clips: null,
    radius: null,
    children: [],
  })

  const laidOut = (input: {
    readonly key: string
    readonly box: Box
    readonly children: readonly DomNode[]
  }): DomNode => ({
    key: input.key,
    fingerprint: null,
    tag: 'div',
    box: input.box,
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: input.children,
  })

  const read = (input: {readonly sizing: FomSizing; readonly states: number; readonly builds: number}) => {
    const edges = [pairedTo('row', '0'), pairedTo('cell', '0/0')]
    const mapping = mappedTo(edges)
    const cell = drawn({key: 'cell', box: {x: 0, y: 0, w: input.states, h: 100}, sizing: input.sizing})
    const row: FomNode = {...drawn({key: 'row', box: ROW, sizing: null}), autoLayout: ACROSS_THE_ROW, children: [cell]}
    const design: Tree<FomNode> = {root: row, byKey: {row, cell}}
    const built = laidOut({key: '0/0', box: {x: 0, y: 0, w: input.builds, h: 100}, children: []})
    const root = laidOut({key: '0', box: ROW, children: [built]})
    const page: Tree<DomNode> = {root, byKey: {'0': root, '0/0': built}}
    const bare = (key: string): CssomNode => ({
      key,
      fingerprint: null,
      declarations: [],
      properties: {},
      container: null,
    })
    const cssom = {root: bare('0'), byKey: {'0': bare('0'), '0/0': bare('0/0')}}
    const measured: Measured = {
      width: 1000,
      interval: {from: 1000, to: 1000, fromEdge: 'range', toEdge: 'range'},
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
      hints: hints.filter((hint) => hint.kind === 'fill'),
      deltas: deltas.filter((one) => one.hint.kind === 'fill'),
    }
  }

  it('says how much of its parent the page gave a child the design told to fill what is left, and reports a share a reader can act on rather than nothing at all', () => {
    const short = read({sizing: FILLS, states: 1000, builds: 400})

    expect(
      short.hints,
      'the hint states the relation the design states and carries no measurement of its own',
    ).toMatchObject([{kind: 'fill', share: 'remaining', basis: 'content'}])
    expect(
      short.deltas,
      'the departure says the page gave it four tenths of the row where the design asks for what is left',
    ).toMatchObject([{honoured: 'violated', observed: '40% of its parent along the axis it is laid out on'}])
    expect(
      short.deltas[0]?.expectedByChance,
      'a share is read in bands across the whole of it, so the finding is no longer as likely by chance as not',
    ).toBeLessThan(1)
  })

  it('says nothing where the page gave it the share the design draws, so an agreement is not reported as a departure', () => {
    const met = read({sizing: FILLS, states: 1000, builds: 1000})

    expect(met.hints, 'a child that fills its parent as the design draws it states no hint at all').toEqual([])
    expect(met.deltas).toEqual([])
  })

  it('scores no share against a child the design told to hug its contents, because a hug is a claim about the node and its contents and not about the share of its parent it takes', () => {
    const spread = read({sizing: HUGS, states: 200, builds: 800})

    expect(spread.hints, 'the hug is still read and still states content').toMatchObject([
      {kind: 'fill', share: 'content', basis: 'content'},
    ])
    expect(
      spread.deltas,
      'and it reaches no verdict about a share, where scoring it against its parent would report every content width the browser measures differently as a layout departure',
    ).toMatchObject([{honoured: 'advisory', observed: null}])
  })
})
