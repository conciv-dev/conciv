import {describe, expect, it} from 'vitest'
import {scoreStated} from '../../src/check/spacing-scorer.js'
import {agreementAt, readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import type {Declaration} from '../../src/model/declaration.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {AutoLayout, CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {FomPaint} from '../../src/model/paint.js'

describe('the stated tree reads a spacing as the grouping it competes in', () => {
  const ROW: AutoLayout = {
    axis: 'row',
    gap: 16,
    padding: null,
    align: 'center',
    justify: 'start',
    wrap: false,
    grow: false,
  }

  const PAINT: FomPaint = {layer: 'solid', color: {r: 1, g: 1, b: 1, a: 1, token: null}}

  const frame = (input: {
    readonly key: string
    readonly x: number
    readonly w: number
    readonly layout: AutoLayout | null
    readonly fills: readonly FomPaint[]
    readonly children: readonly FomNode[]
  }): FomNode => ({
    key: input.key,
    fingerprint: null,
    name: input.key,
    kind: 'frame',
    box: {x: input.x, y: 0, w: input.w, h: 72},
    text: null,
    fills: input.fills,
    stroke: null,
    effects: [],
    opacity: null,
    autoLayout: input.layout,
    reflow: null,
    sizing: null,
    constraints: null,
    variables: {},
    ink: null,
    variants: {},
    clips: null,
    radius: null,
    children: input.children,
  })

  const slot = (key: string, x: number, w: number): FomNode => ({
    ...frame({key, x, w, layout: null, fills: [], children: []}),
    kind: 'text',
    box: {x, y: 16, w, h: 40},
  })

  const designTree = (fills: readonly FomPaint[]) => {
    const one = slot('one', 16, 284)
    const two = slot('two', 316, 284)
    const card = frame({key: 'card', x: 0, w: 600, layout: ROW, fills, children: [one, two]})
    const aside = frame({key: 'aside', x: 648, w: 600, layout: ROW, fills: [], children: []})
    const page = frame({key: 'page', x: 0, w: 1248, layout: {...ROW, gap: 48}, fills: [], children: [card, aside]})
    return {root: page, byKey: {'0:1': page, '0:2': card, '0:3': aside, '0:4': one, '0:5': two}}
  }

  const element = (input: {
    readonly key: string
    readonly x: number
    readonly y: number
    readonly w: number
    readonly h: number
    readonly children: readonly DomNode[]
  }): DomNode => ({
    key: input.key,
    fingerprint: null,
    tag: 'div',
    box: {x: input.x, y: input.y, w: input.w, h: input.h},
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: input.children,
  })

  const styled = (key: string, declarations: readonly Declaration[]): CssomNode => ({
    key,
    fingerprint: null,
    declarations,
    properties: Object.fromEntries(declarations.map((declaration) => [declaration.property, declaration.value])),
    container: null,
  })

  const declared = (property: string, value: string): Declaration => ({
    property,
    value,
    authored: value,
    specificity: [0, 1, 0],
    order: 0,
  })

  const measure = (declarations: readonly Declaration[]): Measured => {
    const left = element({key: 'left', x: 16, y: 16, w: 224, h: 40, children: []})
    const right = element({key: 'right', x: 380, y: 16, w: 204, h: 40, children: []})
    const card = element({key: 'card', x: 0, y: 0, w: 600, h: 72, children: [left, right]})
    const aside = element({key: 'aside', x: 648, y: 0, w: 600, h: 72, children: []})
    const root = element({key: 'root', x: 0, y: 0, w: 1248, h: 72, children: [card, aside]})
    return {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      stamps: [],
      dom: {root, byKey: {root, card, aside, left, right}},
      cssom: {
        root: styled('root', []),
        byKey: {
          root: styled('root', []),
          card: styled('card', declarations),
          aside: styled('aside', []),
          left: styled('left', []),
          right: styled('right', []),
        },
      },
    }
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

  const pairs = () => {
    const edges = [
      pairedTo('0:1', 'root'),
      pairedTo('0:2', 'card'),
      pairedTo('0:3', 'aside'),
      pairedTo('0:4', 'left'),
      pairedTo('0:5', 'right'),
    ]
    return reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
  }

  it('reads the gap inside a card against the gap one level up, calls the page a different grouping when the inside gap outgrows it, lets a painted card outrank what is inside it, and leaves the region root unstated', () => {
    const bare = readStated({design: designTree([]), page: measure([]), mapping: pairs()})
    const card = bare.byPage['card']?.['gap']

    expect(card?.spacing).toEqual({
      design: {inside: 16, around: 48, contained: false},
      page: {inside: 140, around: 48, contained: false},
    })
    expect(card === undefined ? null : scoreStated(card)).toBe('differs')

    const painted = readStated({
      design: designTree([PAINT]),
      page: measure([declared('background-color', 'white')]),
      mapping: pairs(),
    })
    const walled = painted.byPage['card']?.['gap']

    expect(walled?.spacing?.design.contained).toBe(true)
    expect(walled?.spacing?.page.contained).toBe(true)
    expect(walled === undefined ? null : scoreStated(walled)).toBe('agrees')

    const agreements = scoreAgreements(readStated({design: designTree([]), page: measure([]), mapping: pairs()}))

    expect(agreementAt({agreements, key: 'card', property: 'gap'})).toBe('differs')
    expect(agreementAt({agreements, key: 'root', property: 'gap'})).toBe('unstated')
    expect(agreementAt({agreements, key: 'left', property: 'gap'})).toBe('unstated')
  })

  const overlappingDesign = () => {
    const one = slot('one', 16, 284)
    const again = slot('again', 16, 284)
    const card = frame({key: 'card', x: 0, w: 600, layout: ROW, fills: [], children: [one, again]})
    const aside = frame({key: 'aside', x: 648, w: 600, layout: ROW, fills: [], children: []})
    const page = frame({key: 'page', x: 0, w: 1248, layout: {...ROW, gap: 48}, fills: [], children: [card, aside]})
    return {root: page, byKey: {'0:1': page, '0:2': card, '0:3': aside, '0:4': one, '0:5': again}}
  }

  const overlappingPage = (): Measured => {
    const left = element({key: 'left', x: 16, y: 16, w: 224, h: 40, children: []})
    const right = element({key: 'right', x: 16, y: 16, w: 204, h: 40, children: []})
    const card = element({key: 'card', x: 0, y: 0, w: 600, h: 72, children: [left, right]})
    const aside = element({key: 'aside', x: 648, y: 0, w: 600, h: 72, children: []})
    const root = element({key: 'root', x: 0, y: 0, w: 1248, h: 72, children: [card, aside]})
    return {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      stamps: [],
      dom: {root, byKey: {root, card, aside, left, right}},
      cssom: {
        root: styled('root', []),
        byKey: {
          root: styled('root', []),
          card: styled('card', []),
          aside: styled('aside', []),
          left: styled('left', []),
          right: styled('right', []),
        },
      },
    }
  }

  it('reads the gap a design states rather than the overlap its own children leave, and reads no gap at all where the page lays its children over one another, so a page that declares no gap is left unstated rather than called a departure', () => {
    const stated = readStated({design: overlappingDesign(), page: measure([]), mapping: pairs()})

    expect(stated.byPage['card']?.['gap']?.spacing).toEqual({
      design: {inside: 16, around: 48, contained: false},
      page: {inside: 140, around: 48, contained: false},
    })

    const piled = readStated({design: designTree([]), page: overlappingPage(), mapping: pairs()})

    expect(piled.byPage['card']?.['gap']).toBeUndefined()
    expect(agreementAt({agreements: scoreAgreements(piled), key: 'card', property: 'gap'})).toBe('unstated')
  })

  const PADDED: AutoLayout = {...ROW, padding: {top: 16, right: 16, bottom: 16, left: 16}}

  const paddedTree = () => {
    const one = slot('one', 16, 284)
    const two = slot('two', 316, 284)
    const card = frame({key: 'card', x: 0, w: 600, layout: PADDED, fills: [], children: [one, two]})
    const aside = frame({key: 'aside', x: 648, w: 600, layout: ROW, fills: [], children: []})
    const page = frame({key: 'page', x: 0, w: 1248, layout: {...ROW, gap: 48}, fills: [], children: [card, aside]})
    return {root: page, byKey: {'0:1': page, '0:2': card, '0:3': aside, '0:4': one, '0:5': two}}
  }

  it('states an agreement for every property it could compare, so a card whose padding keeps its grouping while its gap flips answers agrees for each padding side and differs for the gap, and answers nothing at all for a side the page never declared rather than lending it the gap verdict', () => {
    const sides = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left']
    const everySide = scoreAgreements(
      readStated({
        design: paddedTree(),
        page: measure(sides.map((property) => declared(property, '24px'))),
        mapping: pairs(),
      }),
    )

    expect(
      everySide['card'],
      'the gap answers twice over, once for the grouping it competes in and once for the length the design states for it, which is the length a finding about it is scored against and no longer carries itself',
    ).toEqual({
      gap: 'differs',
      'stated-gap': 'differs',
      'padding-top': 'agrees',
      'padding-right': 'agrees',
      'padding-bottom': 'agrees',
      'padding-left': 'agrees',
    })

    const oneSide = scoreAgreements(
      readStated({design: paddedTree(), page: measure([declared('padding-top', '24px')]), mapping: pairs()}),
    )

    expect(oneSide['card']).toEqual({gap: 'differs', 'stated-gap': 'differs', 'padding-top': 'agrees'})
    expect(agreementAt({agreements: oneSide, key: 'card', property: 'padding-left'})).toBe('unstated')
    expect(agreementAt({agreements: oneSide, key: 'card', property: 'padding-top'})).toBe('agrees')
  })
})
