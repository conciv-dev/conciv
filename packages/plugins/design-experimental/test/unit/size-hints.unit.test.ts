import {describe, expect, it} from 'vitest'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {SIZE_AXES} from '../../src/check/delta-machine.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Hint} from '../../src/hints/hint.js'
import {SizeSchema} from '../../src/hints/size.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import type {Box} from '../../src/model/geometry.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomKind, FomNode, FomSizing, Measured} from '../../src/model/nodes.js'
import type {PageStamp} from '../../src/page/stamps.js'
import type {Tree} from '../../src/model/tree.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a size the design fixes is read against the box the page lays out, and a box as big as its contents states nothing', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [
      {
        name: '--column-copy',
        value: '248px',
        scheme: 'any',
        condition: '',
        roles: ['size'],
        source: 'tokens.css',
        from: 'parsed',
      },
      {
        name: '--row-feature',
        value: '24px',
        scheme: 'any',
        condition: '',
        roles: ['size'],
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

  const FIXED_BOTH: FomSizing = {h: 'fixed', v: 'fixed'}

  const drawn = (box: Box, sizing: FomSizing | null, kind: FomKind): FomNode => ({
    key: 'column',
    fingerprint: null,
    name: 'Copy',
    kind,
    box,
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

  const laidOut = (box: Box): DomNode => ({
    key: '0',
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

  const styled = (properties: Readonly<Record<string, string>>) => {
    const column: CssomNode = {key: '0', fingerprint: null, declarations: [], properties, container: null}
    return {root: column, byKey: {'0': column}}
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

  const holding = (box: Box, child: FomNode): FomNode => ({
    ...drawn(box, null, 'frame'),
    key: 'holder',
    name: 'Card',
    children: [child],
  })

  const read = (input: {
    readonly states: Box
    readonly lays: Box
    readonly sizing: FomSizing | null
    readonly properties?: Readonly<Record<string, string>>
    readonly kind?: FomKind
    readonly within?: Box
  }) => {
    const edges = [pairedTo('0:1', '0')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const column = drawn(input.states, input.sizing, input.kind ?? 'frame')
    const holder = input.within === undefined ? null : holding(input.within, column)
    const design: Tree<FomNode> =
      holder === null ? {root: column, byKey: {'0:1': column}} : {root: holder, byKey: {'0:0': holder, '0:1': column}}
    const root = laidOut(input.lays)
    const page = {root, byKey: {'0': root}}
    const cssom = styled(input.properties ?? {})
    const measured: Measured = {
      width: 375,
      interval: {from: 375, to: 375, fromEdge: 'range', toEdge: 'range'},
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
    return {hints, deltas}
  }

  const STATES_248_BY_24: Box = {x: 0, y: 0, w: 248, h: 24}

  const LAYS_248_BY_24: Box = {x: 0, y: 0, w: 248, h: 24}

  const LAYS_279_BY_24: Box = {x: 0, y: 0, w: 279, h: 24}

  it('says nothing about a column the page lays out at the width the design fixes', () => {
    const built = read({states: STATES_248_BY_24, lays: LAYS_248_BY_24, sizing: FIXED_BOTH})

    expect(built.hints, 'a page that lays a fixed box out at the size it states departs nowhere').toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('asks for the size token the project names where the page lays the fixed column out wider, and reports the width it laid out and the clamp it declared', () => {
    const built = read({states: STATES_248_BY_24, lays: LAYS_279_BY_24, sizing: FIXED_BOTH})

    expect(built.hints).toMatchObject([
      {
        kind: 'size',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        fixed: [{axis: 'width', size: {token: '--column-copy', as: 'var(--column-copy)'}}],
      },
    ])
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: '279px laid out'}])

    const clamped = read({
      states: STATES_248_BY_24,
      lays: LAYS_279_BY_24,
      sizing: FIXED_BOTH,
      properties: {'max-width': '279px'},
    })
    expect(
      clamped.deltas,
      'a page box held at a width by a clamp states a different fix from a wrong width, so the clamp is reported beside the width',
    ).toMatchObject([{honoured: 'violated', observed: '279px laid out, clamped by max-width: 279px'}])
  })

  it('says nothing at a box as big as its contents, nor at one as big as its parent gives it, however far the page lays it from the design', () => {
    const hugging = read({states: STATES_248_BY_24, lays: LAYS_279_BY_24, sizing: {h: 'hug', v: 'hug'}})
    expect(hugging.hints, 'a hug is no assertion about a number, so a wider page box is no departure').toEqual([])
    expect(hugging.deltas).toEqual([])

    const filling = read({states: STATES_248_BY_24, lays: LAYS_279_BY_24, sizing: {h: 'fill', v: 'fill'}})
    expect(filling.hints, 'a fill is a statement about the parent and not about a number').toEqual([])
    expect(filling.deltas).toEqual([])

    const unread = read({states: STATES_248_BY_24, lays: LAYS_279_BY_24, sizing: null})
    expect(unread.hints, 'a sizing no door stated is unread, and unread is not a hug').toEqual([])
    expect(unread.deltas).toEqual([])
  })

  it('states a fixed size no token names through the escape beside it, saying that neither side authored a step, and scores that escape against the box the page laid out rather than a width the page never declared', () => {
    const built = read({states: {x: 0, y: 0, w: 251, h: 24}, lays: LAYS_279_BY_24, sizing: FIXED_BOTH})

    expect(built.hints).toMatchObject([
      {
        kind: 'escape',
        property: 'width',
        states: {authored: 'nothing-nameable'},
        built: {authored: 'nothing-nameable'},
        departure: null,
      },
    ])
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: '279px laid out'}])
  })

  it('reads each axis on its own, and the worst of the two speaks for the node', () => {
    const both = read({states: STATES_248_BY_24, lays: {x: 0, y: 0, w: 279, h: 40}, sizing: FIXED_BOTH})

    expect(both.hints).toMatchObject([
      {
        kind: 'size',
        fixed: [
          {axis: 'width', size: {token: '--column-copy'}},
          {axis: 'height', size: {token: '--row-feature'}},
        ],
      },
    ])
    expect(both.deltas).toMatchObject([{honoured: 'violated'}])

    const oneAxis = read({states: STATES_248_BY_24, lays: LAYS_279_BY_24, sizing: {h: 'fixed', v: 'hug'}})
    expect(oneAxis.hints, 'a node may fix its width and hug its height, and only the width is read').toMatchObject([
      {kind: 'size', fixed: [{axis: 'width'}]},
    ])
  })

  it('says nothing about a group, a vector or a text run, whose box is what is inside it rather than a size an author fixed', () => {
    const sizedIn = (hints: readonly Hint[]): readonly Hint[] =>
      hints.filter((hint) => hint.kind === 'size' || (hint.kind === 'escape' && SIZE_AXES.includes(hint.property)))

    for (const kind of ['group', 'vector', 'text', 'image'] as const) {
      const built = read({states: STATES_248_BY_24, lays: LAYS_279_BY_24, sizing: FIXED_BOTH, kind})
      expect(
        sizedIn(built.hints),
        `a ${kind} carries no sizing an author set, so the growth a door reports there is the bounds of what is inside it`,
      ).toEqual([])
      expect(built.deltas.filter((delta) => sizedIn([delta.hint]).length > 0)).toEqual([])
    }
  })

  it('says nothing about a box the design does not hold itself, because a design that overruns its own parent asks the page for a size no page can lay out', () => {
    const overrun = read({
      states: {x: 0, y: 0, w: 248, h: 1200},
      lays: {x: 0, y: 0, w: 248, h: 1143},
      sizing: FIXED_BOTH,
      within: {x: 0, y: 0, w: 248, h: 1143},
    })
    expect(
      overrun.hints,
      'the design states 1200px inside a parent it draws 1143px tall, so the page is asked for nothing',
    ).toEqual([])
    expect(overrun.deltas).toEqual([])

    const held = read({
      states: STATES_248_BY_24,
      lays: LAYS_279_BY_24,
      sizing: FIXED_BOTH,
      within: {x: 0, y: 0, w: 375, h: 240},
    })
    expect(held.hints, 'a fixed width its own parent holds is read as before').toMatchObject([
      {kind: 'size', fixed: [{axis: 'width'}]},
    ])
  })

  it('refuses a statement that names one axis twice, because an axis has one fixed size and a second reading of it is another finding', () => {
    const said = {
      kind: 'size',
      target: {model: 'dom', key: '0'},
      design: {model: 'fom', key: '0:1'},
      fixed: [
        {axis: 'width', size: {token: '--column-copy', as: 'var(--column-copy)'}},
        {axis: 'width', size: {token: '--row-feature', as: 'var(--row-feature)'}},
      ],
    }
    expect(SizeSchema.safeParse(said).success).toBe(false)
    expect(SizeSchema.safeParse({...said, fixed: said.fixed.slice(0, 1)}).success).toBe(true)
    expect(SizeSchema.safeParse({...said, fixed: []}).success).toBe(false)
  })
})
