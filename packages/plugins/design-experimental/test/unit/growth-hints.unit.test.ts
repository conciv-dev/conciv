import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {GrowthSchema} from '../../src/hints/growth.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Hint} from '../../src/hints/hint.js'
import type {Declaration} from '../../src/model/declaration.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import type {Box} from '../../src/model/geometry.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, FomSizing, Measured} from '../../src/model/nodes.js'
import type {PageStamp} from '../../src/page/stamps.js'
import type {Tree} from '../../src/model/tree.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a column whose width the page fixes where the design fills, and the silence where either side states nothing', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const A_SECOND = 1000

  const DIALECT: Dialect = {
    tokens: [],
    utilities: [],
    scale: null,
    authored: () => null,
    containerQueries: false,
  }

  const NO_STAMPS: readonly PageStamp[] = []

  const COLUMN: Box = {x: 0, y: 0, w: 368, h: 240}

  const drawn = (sizing: FomSizing | null): FomNode => ({
    key: 'column',
    fingerprint: null,
    name: 'Copy',
    kind: 'frame',
    box: COLUMN,
    text: null,
    fills: [],
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: null,
    reflow: null,
    sizing,
    constraints: null,
    variables: {},
    variants: {},
    clips: null,
    radius: null,
    children: [],
  })

  const holding = (child: FomNode): FomNode => ({
    ...drawn(null),
    key: 'holder',
    name: 'Row',
    box: {x: 0, y: 0, w: 1440, h: 240},
    children: [child],
  })

  const laidOut = (): DomNode => ({
    key: '0',
    fingerprint: null,
    tag: 'div',
    box: COLUMN,
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  })

  const declaring = (value: string, selector?: string): Declaration => ({
    property: 'width',
    value,
    authored: value,
    specificity: [0, selector === undefined ? 0 : 1, 0],
    order: 164,
    ...(selector === undefined ? {} : {selector}),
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

  const grownIn = (hints: readonly Hint[]): readonly Hint[] => hints.filter((hint) => hint.kind === 'growth')

  const read = (input: {
    readonly sizing: FomSizing | null
    readonly declarations: readonly Declaration[]
    readonly alone?: boolean
  }) => {
    const edges = [pairedTo('0:1', '0')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const column = drawn(input.sizing)
    const holder = input.alone === true ? null : holding(column)
    const design: Tree<FomNode> =
      holder === null ? {root: column, byKey: {'0:1': column}} : {root: holder, byKey: {'0:0': holder, '0:1': column}}
    const root = laidOut()
    const page = {root, byKey: {'0': root}}
    const style: CssomNode = {
      key: '0',
      fingerprint: null,
      declarations: input.declarations,
      properties: {display: 'block'},
      container: null,
    }
    const cssom = {root: style, byKey: {'0': style}}
    const measured: Measured = {
      width: 1440,
      interval: {from: 1440, to: 1440, fromEdge: 'range', toEdge: 'range'},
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
    return {hints: grownIn(hints), deltas: deltas.filter((delta) => delta.hint.kind === 'growth')}
  }

  const FILLS: FomSizing = {h: 'fill', v: null}

  const FIXES: FomSizing = {h: 'fixed', v: null}

  it('reports the width the page fixes where the design fills, names it as the utility the page wrote and states no length of its own', () => {
    const built = read({
      sizing: FILLS,
      declarations: [declaring('100%'), declaring('368px', String.raw`.lg\:w-\[368px\]`)],
    })

    expect(built.hints).toEqual([
      {
        kind: 'growth',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        axis: 'width',
        states: 'fill',
        builds: 'fixed',
        authored: {authored: 'utility', utility: 'lg:w-[368px]'},
        why: 'the design states a width that fills what its parent leaves it and the page states a width that is a length fixed at the node itself, so the two arrive at that width differently and a length compared at one width would not say so',
      },
    ])
    expect(
      built.hints.flatMap((hint) => Object.values(hint).filter((said) => typeof said === 'number')),
      'the finding carries no number at all, so no reader pastes a length out of it into the page it is about',
    ).toEqual([])
    expect(built.deltas).toMatchObject([
      {honoured: 'violated', observed: 'a width that is a length fixed at the node itself'},
    ])

    const [found] = built.hints
    expect(
      GrowthSchema.safeParse({...found, builds: 'fill'}).success,
      'a growth states the way each side arrives at the axis, and sides that arrive the same way depart nowhere',
    ).toBe(false)
  })

  it('reports the fill the page states where the design fixes the width, and says nothing where the two arrive the same way', () => {
    const other = read({sizing: FIXES, declarations: [declaring('100%')]})
    expect(other.hints).toMatchObject([{axis: 'width', states: 'fixed', builds: 'fill'}])
    expect(other.deltas).toMatchObject([
      {honoured: 'violated', observed: 'a width that fills what its parent leaves it'},
    ])

    const bothFill = read({sizing: FILLS, declarations: [declaring('100%')]})
    expect(bothFill.hints, 'a page that fills where the design fills departs nowhere').toEqual([])

    const bothFix = read({sizing: FIXES, declarations: [declaring('368px')]})
    expect(
      bothFix.hints,
      'two fixed lengths are a length to compare, which the size kind does against the box the page laid out',
    ).toEqual([])

    const hugs = read({sizing: {h: 'hug', v: null}, declarations: [declaring('368px')]})
    expect(
      hugs.hints,
      'a page that fixes a width where the design hugs its contents departs the same way',
    ).toMatchObject([{states: 'hug', builds: 'fixed'}])
  })

  it('says nothing where either side states nothing, because an unread growth and an unauthored width establish neither a departure nor an agreement', () => {
    const unread = read({sizing: null, declarations: [declaring('368px', String.raw`.lg\:w-\[368px\]`)]})
    expect(unread.hints, 'a door that withholds the growth states nothing for the page to depart from').toEqual([])

    const unauthored = read({sizing: FILLS, declarations: []})
    expect(
      unauthored.hints,
      'a page that authors no width states nothing about how it arrives at one, and the layout default is not a statement to compare',
    ).toEqual([])

    const relative = read({sizing: FILLS, declarations: [declaring('auto')]})
    expect(
      relative.hints,
      'auto is a word whose growth depends on the box it sits in, so it names neither a fill nor a hug nor a length',
    ).toEqual([])

    const alone = read({sizing: FILLS, declarations: [declaring('368px')], alone: true})
    expect(
      alone.hints,
      'a frame no design node holds states its own width as the canvas it was drawn on, which is no growth inside a parent for the page to arrive at differently',
    ).toEqual([])

    const heightOnly = read({sizing: {h: null, v: 'fill'}, declarations: [declaring('368px')]})
    expect(
      heightOnly.hints,
      'each axis is read on its own, so a width the page fixes answers a growth the design states for the width',
    ).toEqual([])
  })

  it('reads the declaration the cascade leaves standing, so a width a later rule of the same weight overrides is not the one reported', () => {
    const overridden = read({
      sizing: FILLS,
      declarations: [
        {...declaring('368px', String.raw`.w-\[368px\]`), order: 10},
        {...declaring('100%', '.w-full'), order: 200},
      ],
    })
    expect(
      overridden.hints,
      'the page states 100% last at the same weight, so what it builds is a fill and the two sides agree',
    ).toEqual([])

    const left = read({
      sizing: FILLS,
      declarations: [
        {...declaring('100%', '.w-full'), order: 10},
        {...declaring('368px', String.raw`.lg\:w-\[368px\]`), order: 200},
      ],
    })
    expect(left.hints, 'and where the fixed width is the rule left standing, it is the one reported').toMatchObject([
      {builds: 'fixed', authored: {authored: 'utility', utility: 'lg:w-[368px]'}},
    ])

    const began = Date.now()
    const adversarial = read({
      sizing: FILLS,
      declarations: [{...declaring('368px', `.${'\\!'.repeat(30)} .y`), order: 10}],
    })
    expect(
      adversarial.hints,
      'a selector naming two elements is no single utility, so the width is reported with nothing named for it',
    ).toMatchObject([{builds: 'fixed', authored: {authored: 'nothing-nameable'}}])
    expect(
      Date.now() - began,
      'and reading that selector is linear in its length: the same shape took over two minutes while the class pattern let a backslash match two ways at once',
    ).toBeLessThan(A_SECOND)
  })
})
