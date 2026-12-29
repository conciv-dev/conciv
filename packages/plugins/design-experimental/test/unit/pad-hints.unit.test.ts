import {describe, expect, it} from 'vitest'
import {readHints} from '../../src/hints/hint-reader.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {Edge} from '../../src/model/edge.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import type {Box, Padding} from '../../src/model/geometry.js'
import type {CssomNode, DomNode, FomNode} from '../../src/model/nodes.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {fitUnit, type Unit} from '../../src/resolve/unit-fit.js'
import type {Region} from '../../src/tools/schemas.js'

describe('a padding is read from what the page states, side by side', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [
      {
        name: '--space-0',
        value: '0px',
        scheme: 'any',
        condition: '',
        roles: ['spacing'],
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
    ink: null,
    variants: {},
    clips: null,
    radius: null,
    children: [],
  })

  const designed = (padding: Padding) => {
    const one = slot('one', {x: 16, y: 16, w: 200, h: 40})
    const other = slot('two', {x: 232, y: 16, w: 352, h: 40})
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
      autoLayout: {
        axis: 'row',
        gap: null,
        padding,
        align: 'stretch',
        justify: 'start',
        wrap: false,
        grow: false,
      },
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      ink: null,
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

  const built = (input: {readonly one: Box; readonly other: Box; readonly under: boolean}) => {
    const left = element('1', input.one)
    const right = element('2', input.other)
    const bare = element('0', {x: 0, y: 0, w: 600, h: 72})
    const wrapper: DomNode = {...element('wrap', {x: 0, y: 0, w: 600, h: 72}), children: [left, right]}
    const root: DomNode = {...bare, children: input.under ? [wrapper] : [left, right]}
    const nested = {'0': root, wrap: wrapper, '1': left, '2': right}
    return {root, byKey: input.under ? nested : {'0': root, '1': left, '2': right}}
  }

  const styled = (properties: Readonly<Record<string, string>>) => {
    const bare = (key: string): CssomNode => ({
      key,
      fingerprint: null,
      declarations: [],
      properties: {},
      container: null,
    })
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
    moved: null,
  })

  const standing = (edge: Edge): StandingEntry => ({
    at: edgeStanding(edge),
    standing: {state: 'matched', edge, runs: 2},
  })

  const readsFrom = (input: {
    readonly padding: Padding
    readonly children: readonly [Box, Box]
    readonly properties: Readonly<Record<string, string>>
    readonly under?: boolean
    readonly unmentioned?: boolean
    readonly unit?: Unit
  }) => {
    const paired = [pairedTo('0:1', '0'), pairedTo('0:2', '1')]
    const edges = input.unmentioned === true ? paired : [...paired, pairedTo('0:3', '2')]
    const mapping = reviveMapping({edges, standings: edges.map(standing), revision: 'r1', fingerprints: null})
    const [one, other] = input.children
    return readHints({
      design: designed(input.padding),
      page: built({one, other, under: input.under === true}),
      cssom: styled(input.properties),
      mapping,
      dialect: DIALECT,
      resolver: ladderResolver,
      unit: input.unit ?? null,
      region: REGION,
    }).hints
  }

  const read = (input: Parameters<typeof readsFrom>[0]) => readsFrom(input).filter((hint) => hint.kind === 'pad')

  const EVEN: Padding = {top: 16, right: 16, bottom: 16, left: 16}

  const NONE: Padding = {top: 0, right: 0, bottom: 0, left: 0}

  const SIDEWAYS: Padding = {top: null, right: 0, bottom: null, left: 0}

  it('asks for the padding-left it can read off a row packed at its start, says the padding-right went unread because it is free space, says the two sides the page already keeps agree, and states a side no token names as a multiple of the unit the design\u2019s own spacings fit', () => {
    expect(
      read({
        padding: EVEN,
        children: [
          {x: 40, y: 16, w: 200, h: 40},
          {x: 260, y: 16, w: 140, h: 40},
        ],
        properties: {},
      }),
    ).toMatchObject([
      {
        kind: 'pad',
        target: {model: 'dom', key: '0'},
        top: 'agreed',
        right: 'unread',
        bottom: 'agreed',
        left: {token: '--space-4', as: 'var(--space-4)'},
      },
    ])

    const unit = fitUnit([4, 8, 8, 12, 16, 24])
    const counted = readsFrom({
      padding: {top: 16, right: 16, bottom: 16, left: 12},
      children: [
        {x: 40, y: 16, w: 200, h: 40},
        {x: 260, y: 16, w: 140, h: 40},
      ],
      properties: {},
      unit: unit ?? undefined,
    })

    expect(
      counted.filter((hint) => hint.kind === 'pad'),
      'a side no token of the project names states how many of the unit the design\u2019s own spacings fit it is, in a shape no reader can mistake for a token to go and look up and none that spells the length out as a number',
    ).toMatchObject([
      {kind: 'pad', top: 'agreed', right: 'unread', bottom: 'agreed', left: {fitted: 'calc(var(--space) * 3)'}},
    ])

    expect(
      counted.flatMap((hint) => (hint.kind === 'escape' ? [hint.why] : [])),
      'and the answer names the unit those multiples count, and asks for it to be declared at the base the design\u2019s own spacings fit, without spelling that base as a length anywhere a reader could take the number instead',
    ).toEqual([
      "the design states 6 spacings and 6 of them are whole multiples of one base its own spacings fit; that base is fitted from the design's own numbers and is no token either side names, so every pad and gap below states its count of it as a multiple of --space, which nothing declares yet, and declaring --space once at the root, at the base the design's own spacings fit, is what turns those multiples into a name the project has",
    ])
  })

  it('declares the unit of a region whose own spacings fit a base even where no pad or gap of this width counts from it, because the declaration is a statement about the design and not about any one amount', () => {
    const named = readsFrom({
      padding: EVEN,
      children: [
        {x: 40, y: 16, w: 200, h: 40},
        {x: 260, y: 16, w: 140, h: 40},
      ],
      properties: {},
      unit: fitUnit([8, 12, 16, 24]) ?? undefined,
    })

    expect(
      named.flatMap((hint) => (hint.kind === 'escape' ? [hint.property] : [])),
      'the region states its unit once, at a paired node under it',
    ).toEqual(['--space'])

    expect(
      named.filter((hint) => hint.kind === 'pad'),
      'and every side the project already names is still named by the token and not by a count of that base',
    ).toMatchObject([{kind: 'pad', left: {token: '--space-4', as: 'var(--space-4)'}}])
  })

  it('takes the padding the page states over the inset its children happen to leave', () => {
    expect(
      read({
        padding: EVEN,
        children: [
          {x: 16, y: 16, w: 200, h: 40},
          {x: 350, y: 16, w: 234, h: 40},
        ],
        properties: {'padding-left': '48px'},
      }),
    ).toMatchObject([{kind: 'pad', top: 'agreed', right: 'unread', bottom: 'agreed', left: {token: '--space-4'}}])
  })

  it('reports a design that states no padding at all against a page that has one, saying the absence out loud rather than naming the zero token the project happens to carry', () => {
    expect(
      read({
        padding: NONE,
        children: [
          {x: 0, y: 0, w: 300, h: 72},
          {x: 300, y: 0, w: 300, h: 72},
        ],
        properties: {'padding-left': '16px'},
      }),
    ).toMatchObject([{kind: 'pad', top: 'agreed', right: 'unread', bottom: 'agreed', left: 'none'}])
  })

  it('says the measured zero out loud and names the side the design source never stated as unstated rather than leaving it blank, so a frame read on two sides of four departs on one and says of the other three which silence each one is', () => {
    expect(
      read({
        padding: SIDEWAYS,
        children: [
          {x: 0, y: 0, w: 300, h: 72},
          {x: 300, y: 0, w: 300, h: 72},
        ],
        properties: {'padding-left': '16px', 'padding-top': '24px'},
      }),
    ).toMatchObject([{kind: 'pad', top: 'unstated', right: 'unread', bottom: 'unstated', left: 'none'}])
  })

  it('asks nothing of a node whose design children paired below its own, because the inset of a grandchild is not a padding', () => {
    expect(
      read({
        padding: NONE,
        children: [
          {x: 66, y: 6, w: 300, h: 60},
          {x: 366, y: 6, w: 234, h: 60},
        ],
        properties: {},
        under: true,
      }),
    ).toEqual([])
  })

  it('asks nothing of a node whose own children sit flush against its box and whose design states no padding, counting the child the design never mentions', () => {
    expect(
      read({
        padding: NONE,
        children: [
          {x: 0, y: 0, w: 300, h: 72},
          {x: 300, y: 0, w: 300, h: 72},
        ],
        properties: {},
        unmentioned: true,
      }),
    ).toEqual([])
  })

  it('leaves a child with no area out of the hug, so a hidden element parked at the page origin asks nothing of any side', () => {
    expect(
      read({
        padding: EVEN,
        children: [
          {x: 0, y: 0, w: 0, h: 0},
          {x: 16, y: 16, w: 568, h: 40},
        ],
        properties: {},
      }),
    ).toEqual([])
  })

  it('asks nothing of the side opposite a child that escapes the box, because the boxes that overflow one side describe no content edge at all', () => {
    expect(
      read({
        padding: EVEN,
        children: [
          {x: 16, y: -10, w: 200, h: 50},
          {x: 300, y: 40, w: 284, h: 20},
        ],
        properties: {},
      }),
    ).toEqual([])
  })

  it('asks nothing of a side whose children reach outside the box, because a negative inset is not a padding', () => {
    expect(
      read({
        padding: NONE,
        children: [
          {x: -10, y: 0, w: 310, h: 72},
          {x: 300, y: 0, w: 300, h: 72},
        ],
        properties: {},
      }),
    ).toEqual([])
  })
})
