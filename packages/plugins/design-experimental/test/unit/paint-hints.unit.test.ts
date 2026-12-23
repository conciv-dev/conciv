import {describe, expect, it} from 'vitest'
import {deltaE2000, readComponents, readLab, type Lab} from '../../src/check/color-scorer.js'
import {deltaMachine} from '../../src/check/delta-machine.js'
import {readStated, scoreAgreements} from '../../src/check/stated-tree.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'
import type {Color, FomPaint} from '../../src/model/paint.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a colour the design states is read against the colour the page paints', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const ORIGIN: Lab = {lightness: 0, a: 0, b: 0}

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
      radius: null,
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
    textBoxes: null,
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
        design,
        stated,
        hints,
        observed: [measured],
        pairs: edges,
        standings: edges.map(standing),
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
        why: 'the design states #111111 for background-color and the page renders rgb(255, 255, 255), which the project names no color token for either; the project names no color tokens at all, so the step that states #111111 here is a color token of #111111 the theme does not name yet, so the two depart and which of them is wrong is not established here',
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
      'the design states a colour outside any variable of its own against a page that renders a token, so the design is the side the answer suspects',
    ).toContain('the design is the side more likely wrong')
    expect(
      why,
      'a reader is told the step that closes it on the project side, not merely what the project is missing',
    ).toContain('so the step that states #252525 here is a color token of #252525 the theme does not name yet')
    expect(
      why,
      'and the design is not offered the nearest token as a second step, because that token is further than one notation from what the design states',
    ).not.toContain('two steps that close it')
    expect(why, 'and the answer never tells a reader to wait for the design to be checked').not.toContain('leave')
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: RENDERED, pair: {left: {key: '0:1'}}}])
  })

  const BOUND: readonly FomPaint[] = [{layer: 'solid', color: {r: 37, g: 37, b: 37, a: 1, token: 'ink/900'}}]

  it('leaves which side is wrong unestablished where the design states its colour through a variable of its own, because a project that cannot express a value is no evidence that the design is wrong', () => {
    const built = read({fills: BOUND, properties: {'background-color': RENDERED}, dialect: SHADCN})

    expect(built.hints).toMatchObject([
      {
        kind: 'escape',
        design: {model: 'fom', key: '0:1'},
        property: 'background-color',
        departure: {renders: RENDERED, suspect: 'undecided'},
      },
    ])
    const [escaped] = built.hints
    const why = escaped !== undefined && escaped.kind === 'escape' ? escaped.why : ''
    expect(
      escaped !== undefined && escaped.kind === 'escape' ? escaped.states : null,
      'the variable the design binds is what the design authored, because it is the thing the two sides disagree about',
    ).toEqual({authored: 'variable', variable: 'ink/900'})
    expect(
      why,
      'and the sentence names a variable without naming which, because the places of one family are bound by variables of their own',
    ).toContain('binds background-color to a variable')
    expect(
      why,
      'the design states the colour as deliberately as the page states its token, so neither side is called the suspect',
    ).toContain('which of them is wrong is not established here')
    expect(why, 'and nothing claims the design is the side more likely wrong').not.toContain(
      'the design is the side more likely wrong',
    )
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: RENDERED, pair: {left: {key: '0:1'}}}])
  })

  const WITHIN_ONE_NOTATION: readonly FomPaint[] = [{layer: 'solid', color: {r: 20, g: 20, b: 20, a: 1, token: null}}]

  const UNNAMED_PAGE = 'rgb(255, 255, 255)'

  it('names the design taking the nearest token as the second step where that token is within one notation of what the design states, while still leaving which side is wrong unestablished', () => {
    const built = read({fills: WITHIN_ONE_NOTATION, properties: {'background-color': UNNAMED_PAGE}, dialect: SHADCN})

    const [escaped] = built.hints
    const why = escaped !== undefined && escaped.kind === 'escape' ? escaped.why : ''
    expect(
      escaped?.kind === 'escape' ? escaped.departure : null,
      'a token the project happens to hold near what the design states is no evidence about which side is wrong, so neither side is called the suspect',
    ).toMatchObject({renders: UNNAMED_PAGE, suspect: 'undecided'})
    expect(
      why,
      'both ways to close the departure are named, because the design taking a token this near is a renaming the reader can weigh against adding one',
    ).toContain('two steps that close it')
    expect(why, 'the token the design would take is named with what taking it does').toContain(
      'or the design taking --foreground, which sits within one notation of #141414 and renames the value rather than repainting it',
    )
    expect(
      why,
      'and naming the second step establishes no verdict: which side is wrong is still unestablished',
    ).toContain('which of them is wrong is not established here')
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: UNNAMED_PAGE, pair: {left: {key: '0:1'}}}])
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

  const BLUE_500 = '--color-blue-500'

  const MUTED = '--muted-foreground'

  const TAILWIND_FOUR: Dialect = {
    tokens: [
      {
        name: BLUE_500,
        value: 'oklch(0.623 0.214 259.815)',
        scheme: 'any',
        condition: '',
        roles: ['color'],
        source: 'tokens.css',
        from: 'parsed',
      },
      {
        name: MUTED,
        value: 'oklch(0.556 0 0)',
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

  const KIT_BLUE: Color = {r: 59, g: 130, b: 246, a: 1, token: null}

  const KIT_GRAY: Color = {r: 75, g: 85, b: 99, a: 1, token: null}

  const BLUE_VARIABLE = 'other-colors/blue/blue-500-10'

  const GRAY_VARIABLE = 'gray/gray-500'

  const TINTED_BLUE = 'oklab(0.623 -0.0378409 -0.210628 / 0.1)'

  const RENDERED_MUTED = 'oklch(0.556 0 0)'

  const boundTo = (colour: Color, variable: string | null): readonly FomPaint[] => [
    {layer: 'solid', color: {...colour, token: variable}},
  ]

  const apart = (design: Color, renders: string): number =>
    deltaE2000(readLab(readComponents(design)) ?? ORIGIN, readLab(renders) ?? ORIGIN)

  it('says nothing where a bound fill and the page are one notation of one token apart, and still departs where the same two colours are bound to nothing', () => {
    const {flatAreaDeltaE2000, boundNotationDeltaE2000} = MEASURED_TOLERANCES.color
    const drift = apart(KIT_BLUE, TINTED_BLUE)

    expect(
      drift,
      'a notation of a token is further off than the flat floor, which is why distance alone reads it as a departure',
    ).toBeGreaterThan(flatAreaDeltaE2000)
    expect(
      drift,
      'and no further off than the floor a binding is measured at, which is why the binding settles it',
    ).toBeLessThanOrEqual(boundNotationDeltaE2000)

    const bound = read({
      fills: boundTo(KIT_BLUE, BLUE_VARIABLE),
      properties: {'background-color': TINTED_BLUE},
      dialect: TAILWIND_FOUR,
    })

    expect(bound.hints).toEqual([])
    expect(bound.deltas).toEqual([])

    const unbound = read({
      fills: boundTo(KIT_BLUE, null),
      properties: {'background-color': TINTED_BLUE},
      dialect: TAILWIND_FOUR,
    })

    expect(unbound.hints).toMatchObject([
      {kind: 'escape', property: 'background-color', departure: {renders: TINTED_BLUE, suspect: 'design'}},
    ])
    expect(unbound.deltas).toMatchObject([{honoured: 'violated', observed: TINTED_BLUE}])
  })

  it('still departs where a bound fill is further off than one notation of one token, and names the variable and the floor it was measured at', () => {
    const {boundNotationDeltaE2000} = MEASURED_TOLERANCES.color

    expect(
      apart(KIT_GRAY, RENDERED_MUTED),
      'two design systems that name a colour alike state different colours, and that distance is what a binding must not swallow',
    ).toBeGreaterThan(boundNotationDeltaE2000)

    const built = read({
      fills: boundTo(KIT_GRAY, GRAY_VARIABLE),
      properties: {'background-color': RENDERED_MUTED},
      dialect: TAILWIND_FOUR,
    })
    const [escaped] = built.hints
    const why = escaped !== undefined && escaped.kind === 'escape' ? escaped.why : ''
    const bound = escaped !== undefined && escaped.kind === 'escape' ? escaped.states : null

    expect(bound, 'the remedy is the variable the design bound, not the hex it happens to state').toEqual({
      authored: 'variable',
      variable: GRAY_VARIABLE,
    })
    expect(
      why,
      'and the sentence names a variable without naming which, because one family of places is one fix however many variables carried it',
    ).toContain('binds background-color to a variable')
    expect(
      why,
      'and the answer says which floor the two were measured at, so the reader can tell a binding was read',
    ).toContain(`compared at ${String(boundNotationDeltaE2000)} delta E`)
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: RENDERED_MUTED}])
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
