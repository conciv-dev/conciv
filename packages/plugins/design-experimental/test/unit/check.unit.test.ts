import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Tree} from '../../src/model/tree.js'
import type {Delta} from '../../src/model/check.js'
import type {Box} from '../../src/model/geometry.js'
import type {Spaced} from '../../src/hints/amount.js'
import type {Region} from '../../src/tools/schemas.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {readHints} from '../../src/hints/hint-reader.js'
import type {KeyedFile} from '../../src/model/opening.js'
import {readDeltas} from '../../src/check/read-deltas.js'
import {deltaMachine} from '../../src/check/delta-machine.js'
import type {Declaration} from '../../src/model/declaration.js'
import {mappedTo, pairedTo, standing} from '../utils/paired.js'
import {readSourcePlaces} from '../../src/tools/source-place.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {readReading} from '../../src/vocabulary/reading-harvest.js'
import {fitUnit, readStatedSpacings} from '../../src/resolve/unit-fit.js'
import type {Spacing, Stated, StatedTree} from '../../src/model/stated.js'
import {agreementAt, GAP_PROPERTY, scoreAgreements} from '../../src/check/stated-tree.js'
import {harvestCss, joinHarvests, readDialect} from '../../src/vocabulary/css-harvest.js'
import {edgeStanding, reviveMapping, type StandingEntry} from '../../src/model/mapping.js'
import {type Ballot, COVER_ANCHOR, COVER_JOINED, type Edge} from '../../src/model/edge.js'
import type {AutoLayout, CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'

describe('the check reads a built region against the design it came from', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [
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

  const declared = (property: string, value: string): Declaration => ({
    property,
    value,
    authored: value,
    specificity: [0, 1, 0],
    order: 0,
  })

  const slot = (key: string, x: number, w: number): FomNode => ({
    key,
    fingerprint: null,
    name: key,
    kind: 'text',
    box: {x, y: 16, w, h: 40},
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

  const first = slot('one', 16, 284)
  const second = slot('two', 316, 284)

  const card: FomNode = {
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
      gap: 16,
      padding: {top: 16, right: 16, bottom: 16, left: 16},
      align: 'center',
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
    children: [first, second],
  }

  const design = {root: card, byKey: {'0:1': card, '0:2': first, '0:3': second}}

  const element = (key: string, x: number, w: number): DomNode => ({
    key,
    fingerprint: null,
    tag: 'div',
    box: {x, y: 16, w, h: 40},
    text: null,
    textBoxes: null,
    rendered: null,
    marks: [],
    role: null,
    label: null,
    children: [],
  })

  const left = element('1', 16, 224)
  const right = element('2', 380, 204)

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
    children: [left, right],
  }

  const bare = (key: string): CssomNode => ({key, fingerprint: null, declarations: [], properties: {}, container: null})

  const STAMPS: readonly PageStamp[] = [
    {node: '0', key: 'card', site: 'app/card.tsx:12:4', list: null, tag: 'div', parent: null},
  ]

  const measure = (style: CssomNode): Measured => ({
    width: 1280,
    interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
    taken: 'live',
    dom: {root, byKey: {'0': root, '1': left, '2': right}},
    cssom: {root: style, byKey: {'0': style, '1': bare('1'), '2': bare('2')}},
    stamps: STAMPS,
  })

  const AUTHORED: readonly KeyedFile[] = [
    {
      file: 'app/card.tsx',
      openings: {
        0: {key: 'card', tag: 'Card', text: '<Card>', props: [{name: 'tone', kind: 'enum', values: []}], source: null},
      },
    },
  ]

  const check = (style: CssomNode, tree: Tree<FomNode> = design) => {
    const edges = [pairedTo('0:1', '0'), pairedTo('0:2', '1'), pairedTo('0:3', '2')]
    const mapping = mappedTo(edges)
    const built = measure(style)
    const {hints} = readHints({
      design: tree,
      page: built.dom,
      cssom: built.cssom,
      mapping,
      dialect: DIALECT,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    return {
      measured: built,
      hints,
      deltas: readDeltas({design: tree, hints, mapping, page: built, region: REGION}),
    }
  }

  const styled = (properties: Readonly<Record<string, string>>): CssomNode => ({
    key: '0',
    fingerprint: null,
    declarations: Object.entries(properties).map(([property, value]) => declared(property, value)),
    properties,
    container: null,
  })

  const FLEX_ROW = {
    display: 'flex',
    'flex-direction': 'row',
    'flex-wrap': 'nowrap',
    'align-items': 'center',
    'justify-content': 'normal',
  }

  it('asks for the gap as the token the project names rather than a pixel, keeps the gap of a region root advisory because no distance one level up competes with it, holds the agreeing flow honoured, and says which file, line and column the element it asks about was written at, or, when the run read no stamp at all, that nothing was looked up rather than that the element carries none', () => {
    const built = check(styled({...FLEX_ROW, 'column-gap': '140px'}))

    expect(built.hints.filter((hint) => hint.kind === 'escape')).toEqual([])
    expect(built.hints.filter((hint) => hint.kind === 'gap')).toMatchObject([
      {amount: {token: '--space-4', as: 'var(--space-4)'}, axis: 'row'},
    ])
    expect(built.deltas.filter((delta) => delta.honoured === 'violated')).toEqual([])
    expect(built.deltas.filter((delta) => delta.honoured === 'advisory')).toMatchObject([
      {hint: {kind: 'gap'}, observed: '140px', pair: {left: {key: '0:1'}}},
    ])
    expect(built.deltas.filter((delta) => delta.honoured === 'honoured')).toMatchObject([
      {
        hint: {kind: 'flow', axis: 'row'},
        observed: 'axis=row, wrap=none, align=center, justify=start',
        expectedByChance: 1 / 225,
      },
    ])

    const asked = {hints: built.hints, also: [], route: '/', correspondence: [], components: []}
    expect(readSourcePlaces({...asked, stamps: built.measured.stamps, openings: AUTHORED})).toEqual([
      {
        target: {model: 'dom', key: '0'},
        component: null,
        unread: null,
        source: {
          file: 'app/card.tsx',
          line: 12,
          column: 4,
          component: 'Card',
          props: [{name: 'tone', kind: 'enum', values: []}],
        },
      },
    ])
    expect(
      readSourcePlaces({...asked, stamps: [], openings: []}),
      'a run that read no stamp table says it looked nothing up, rather than saying this element carries no stamp',
    ).toEqual([
      {
        target: {model: 'dom', key: '0'},
        source: null,
        component: null,
        unread: expect.stringContaining('no stamp anywhere'),
      },
    ])
  })

  const framed = (layout: AutoLayout, children: readonly FomNode[]): Tree<FomNode> => {
    const frame: FomNode = {...card, autoLayout: layout, children: [...children]}
    return {
      root: frame,
      byKey: {'0:1': frame, ...Object.fromEntries(children.map((child, at) => [`0:${at + 2}`, child]))},
    }
  }

  const sized = (key: string, box: Box): FomNode => ({...slot(key, box.x, box.w), box})

  const boxed = (key: string, box: Box): DomNode => ({...element(key, box.x, box.w), box})

  const showing = (children: readonly DomNode[]): Tree<DomNode> => {
    const top: DomNode = {...root, children: [...children]}
    return {root: top, byKey: {'0': top, ...Object.fromEntries(children.map((child) => [child.key, child]))}}
  }

  const PAGE: Tree<DomNode> = {root, byKey: {'0': root, '1': left, '2': right}}

  const readsFrom = (one: {
    readonly design: Tree<FomNode>
    readonly page: Tree<DomNode>
    readonly style: CssomNode
    readonly dialect?: Dialect
  }) => {
    const edges = [pairedTo('0:1', '0'), pairedTo('0:2', '1'), pairedTo('0:3', '2')]
    const mapping = mappedTo(edges)
    return readHints({
      design: one.design,
      page: one.page,
      cssom: measure(one.style).cssom,
      mapping,
      dialect: one.dialect ?? DIALECT,
      resolver: ladderResolver,
      unit: fitUnit(readStatedSpacings(one.design)),
      region: REGION,
    }).hints
  }

  const STATES_NOTHING: AutoLayout = {
    axis: 'row',
    gap: 0,
    padding: {top: 0, right: 0, bottom: 0, left: 0},
    align: 'center',
    justify: 'start',
    wrap: false,
    grow: false,
  }

  it('says none where the design states a zero the page disagrees with, says the two agree where the page already keeps what the design states, and keeps a stated zero apart from a side it asks nothing about and from a side it could not read', () => {
    const agreed = readsFrom({
      design: framed(STATES_NOTHING, [
        sized('one', {x: 0, y: 0, w: 300, h: 72}),
        sized('two', {x: 300, y: 0, w: 300, h: 72}),
      ]),
      page: showing([boxed('1', {x: 0, y: 0, w: 300, h: 72}), boxed('2', {x: 300, y: 0, w: 300, h: 72})]),
      style: styled({...FLEX_ROW}),
    })

    expect(agreed.map((hint) => hint.kind)).toEqual(['flow'])

    const disagreed = readsFrom({design: framed(STATES_NOTHING, [first, second]), page: PAGE, style: styled(FLEX_ROW)})

    expect(disagreed.filter((hint) => hint.kind === 'escape')).toEqual([])
    expect(disagreed.filter((hint) => hint.kind === 'gap')).toMatchObject([{amount: 'none', axis: 'row'}])
    expect(
      disagreed.filter((hint) => hint.kind === 'pad'),
      'the side the page disagrees with says the zero out loud, and the three sides whose padding the boxes cannot tell say they went unread rather than saying nothing',
    ).toMatchObject([{top: 'unread', right: 'unread', bottom: 'unread', left: 'none'}])

    const mixed = readsFrom({
      design: framed(
        {...STATES_NOTHING, gap: 16, padding: {top: 0, right: 16, bottom: 0, left: 16}, align: 'stretch'},
        [first, second],
      ),
      page: PAGE,
      style: styled(FLEX_ROW),
    })

    expect(mixed.filter((hint) => hint.kind === 'escape')).toEqual([])
    expect(
      mixed.filter((hint) => hint.kind === 'pad'),
      'the two zeroes the page disagrees with say none, the side whose 16px the page already keeps says the two agree, and the side the boxes cannot tell says it went unread, so no two of those three read alike',
    ).toMatchObject([{top: 'none', right: 'unread', bottom: 'none', left: 'agreed'}])
    expect(mixed.filter((hint) => hint.kind === 'gap')).toMatchObject([
      {amount: {token: '--space-4', as: 'var(--space-4)'}},
    ])
  })

  it('writes fitted gaps and pads in the project spacing step and measures distributed gaps from the children', () => {
    const css = ':root { --spacing: 0.25rem } .p-2 { padding: calc(var(--spacing) * 2) } .w-1 { width: var(--spacing) }'
    const style = {...styled({...FLEX_ROW, 'padding-right': '16px'}), variables: {'--spacing': '0.25rem'}}
    const dialect = readDialect(
      joinHarvests([readReading({nodes: [style]}).harvest, harvestCss({source: 'styles.css', css, from: 'parsed'})]),
    )
    const layout = {...STATES_NOTHING, gap: 86, padding: {top: 16, right: 100, bottom: 16, left: 74}}
    const hints = readsFrom({design: framed(layout, [first, second]), page: PAGE, style, dialect})

    expect(hints.filter((hint) => hint.kind === 'gap')).toMatchObject([
      {amount: {fitted: 'calc(var(--spacing) * 21.5)'}},
    ])
    expect(hints.filter((hint) => hint.kind === 'pad')).toMatchObject([
      {left: {fitted: 'calc(var(--spacing) * 18.5)'}, right: {token: '--spacing', as: 'calc(var(--spacing) * 25)'}},
    ])
    expect(hints.filter((hint) => hint.kind === 'escape')).toEqual([])
    const marks = [slot('one', 0, 252), slot('two', 348, 252)]
    const distributed = (stated: number, drawn: number) =>
      readsFrom({
        design: framed({...STATES_NOTHING, justify: 'between', gap: stated}, marks),
        page: showing([element('1', 0, 348 - drawn), element('2', 348, 252)]),
        style: styled({...FLEX_ROW, 'justify-content': 'space-between', 'column-gap': '24px'}),
        dialect,
      }).filter((hint) => hint.kind === 'gap' || hint.kind === 'escape')
    expect(distributed(24, 86)).toEqual([])
    expect(distributed(120, 96)).toEqual([])
    expect(distributed(120, 120)).toMatchObject([{kind: 'gap', amount: {as: 'calc(var(--spacing) * 24)'}}])
    expect(
      ladderResolver.resolve({value: {property: 'width', px: 70}, dialect, unit: null, element: null}),
    ).toMatchObject({
      why: 'the project names size with --spacing, the nearest of them further from the 70px the design states than one step of the scale it belongs to, so no token of the project names it',
    })
  })

  const flowing = (key: string, children: readonly FomNode[]): FomNode => ({
    ...card,
    key,
    name: key,
    autoLayout: {...STATES_NOTHING, gap: null, padding: null},
    children: [...children],
  })

  const COLUMN_READING = 'axis=column, wrap=unread, align=unread, justify=unread'

  it('weighs the parts of a flow that depart and requires every part to agree before honouring it', () => {
    const row = {...FLEX_ROW, 'align-items': 'flex-start', 'justify-content': 'space-between'}
    const footer = framed({...STATES_NOTHING, align: 'start', justify: 'between'}, [first, second])
    const flow = (properties: Readonly<Record<string, string>>) =>
      check(styled(properties), footer).deltas.find((delta) => delta.hint.kind === 'flow')

    expect(flow(row)).toMatchObject({honoured: 'honoured', expectedByChance: 1 / 225})
    expect(flow({...row, 'justify-content': 'center'})).toMatchObject({
      honoured: 'violated',
      observed: 'axis=row, wrap=none, align=start, justify=center',
      expectedByChance: 1 / 5,
    })
    expect(flow({...row, 'align-items': 'normal'})).toMatchObject({
      honoured: 'violated',
      observed: 'axis=row, wrap=none, align=stretch, justify=between',
      expectedByChance: 1 / 5,
    })
    expect(flow({...row, 'flex-wrap': 'wrap'})).toMatchObject({honoured: 'violated', expectedByChance: 1 / 3})
    expect(flow({...FLEX_ROW, 'flex-direction': 'column', 'flex-wrap': 'wrap-reverse'})).toMatchObject({
      honoured: 'violated',
      observed: 'axis=column, wrap=at-child-min, align=center, justify=start',
      expectedByChance: 1 / 225,
    })
    expect(flow({display: 'inline-flex', 'justify-content': 'center'})).toMatchObject({
      honoured: 'violated',
      observed: 'axis=unread, wrap=unread, align=unread, justify=center',
      expectedByChance: 1 / 5,
    })
    expect(flow({...row, display: 'grid'})).toMatchObject({
      honoured: 'advisory',
      observed: 'axis=unread, wrap=unread, align=unread, justify=unread',
      expectedByChance: 1,
    })
    expect(flow({...row, display: 'block'})).toMatchObject({
      honoured: 'violated',
      observed: COLUMN_READING,
      expectedByChance: 1 / 3,
    })
    expect(flow({display: 'flex', 'flex-direction': 'row'})).toMatchObject({
      honoured: 'advisory',
      expectedByChance: 1 / 3,
    })
  })

  it('says which design node each hint was read from, so two design nodes naming one element answer with one delta each rather than every hint against both', () => {
    const inner = flowing('0:5', [])
    const outer = flowing('0:4', [inner])
    const fanned = {root: outer, byKey: {'0:4': outer, '0:5': inner}}
    const region: Region = {model: 'fom', key: '0:4'}
    const edges = [pairedTo('0:4', '0'), pairedTo('0:5', '0')]
    const mapping = mappedTo(edges)
    const built = measure(styled(FLEX_ROW))
    const {hints} = readHints({
      design: fanned,
      page: {root, byKey: {'0': root, '1': left, '2': right}},
      cssom: null,
      mapping,
      dialect: DIALECT,
      resolver: ladderResolver,
      unit: null,
      region,
    })
    const deltas = readDeltas({design: fanned, hints, mapping, page: built, region})

    expect(hints).toMatchObject([
      {kind: 'flow', target: {model: 'dom', key: '0'}, design: {model: 'fom', key: '0:4'}},
      {kind: 'flow', target: {model: 'dom', key: '0'}, design: {model: 'fom', key: '0:5'}},
    ])
    expect(deltas).toMatchObject([
      {hint: {design: {model: 'fom', key: '0:4'}}, pair: {left: {key: '0:4'}}, honoured: 'honoured'},
      {hint: {design: {model: 'fom', key: '0:5'}}, pair: {left: {key: '0:5'}}, honoured: 'honoured'},
    ])
  })

  const FILLS_WHAT_HOLDS_IT: Box = {x: 0, y: 0, w: 600, h: 72}

  const filler = (key: string): DomNode => ({...element(key, 0, 600), box: FILLS_WHAT_HOLDS_IT})

  const flows = (input: {readonly design: string; readonly target: string}): Hint => ({
    kind: 'flow',
    target: {model: 'dom', key: input.target},
    design: {model: 'fom', key: input.design},
    axis: 'row',
    wrap: 'none',
    align: 'center',
    justify: 'start',
  })

  it('addresses a finding on a page node the canonicalization absorbed into a unit by that unit and lists the page nodes the unit holds, leaves a finding on a node it absorbed nowhere naming that node, and says the unit is unread where the node was never measured rather than naming the node as itself', () => {
    const one = filler('f1')
    const other = filler('f2')
    const top: DomNode = {...root, children: [one, other, right]}
    const page: Tree<DomNode> = {root: top, byKey: {'0': top, f1: one, f2: other, '2': right}}
    const style = styled(FLEX_ROW)
    const built: Measured = {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: page,
      cssom: {root: style, byKey: {'0': style, f1: bare('f1'), f2: bare('f2'), '2': bare('2')}},
      stamps: STAMPS,
    }
    const edges = [pairedTo('0:1', 'f1'), pairedTo('0:2', '2'), pairedTo('0:3', 'never-measured')]
    const hints: readonly Hint[] = [
      flows({design: '0:1', target: 'f1'}),
      flows({design: '0:2', target: '2'}),
      flows({design: '0:3', target: 'never-measured'}),
    ]
    const deltas = deltaMachine({
      design,
      stated: NO_STATED,
      hints,
      observed: [built],
      pairs: edges,
      standings: edges.map(standing),
      region: REGION,
    }).deltas

    expect(deltas.map((delta) => delta.address)).toEqual([
      {
        names: 'unit',
        node: {model: 'dom', key: 'f1'},
        unit: {model: 'dom', key: '0'},
        members: [
          {model: 'dom', key: 'f1'},
          {model: 'dom', key: 'f2'},
        ],
      },
      {names: 'node', node: {model: 'dom', key: '2'}},
      {names: 'unread', node: {model: 'dom', key: 'never-measured'}},
    ])
    expect(
      deltas.map((delta) => delta.pair.right.key),
      'the member the pairing picked is kept beside the unit, so the unit address is resolvable back to the node it stands for',
    ).toEqual(['f1', '2', 'never-measured'])
  })

  const COLUMN = {display: 'flex', 'flex-direction': 'column'}

  const CONFIDENT_ENOUGH_TO_SCORE = 0.9933

  const THE_ROOT_THE_ASSIGNMENT_FORCED = 0.5162

  const SEATED = {structure: 0.5, geometry: 0.278, family: 0.748}

  const FITTER = {geometry: 0.696}

  it('states a departure only where the pairing is confident enough to be read against, so a reading taken on a pair the assignment forced says it is unconfident and reaches no verdict while the reading itself is kept, and says a seat another candidate fits the stated box better than twice as well is outscored however confident the edge was', () => {
    const confidently = {...pairedTo('0:1', '0'), confidence: CONFIDENT_ENOUGH_TO_SCORE}
    const forced = {...pairedTo('0:2', '0'), confidence: THE_ROOT_THE_ASSIGNMENT_FORCED}
    const seated: Ballot = {candidate: {model: 'dom', key: '0'}, score: {total: 1.526, terms: SEATED}, chosen: true}
    const fitter: Ballot = {candidate: {model: 'dom', key: '2'}, score: {total: 0.696, terms: FITTER}, chosen: false}
    const outscored: Edge = {...pairedTo('0:3', '0'), reason: {by: 'vote', ballots: [seated, fitter]}}
    const edges: readonly Edge[] = [confidently, forced, outscored]
    const hints = edges.map((edge) => flows({design: edge.left.key, target: '0'}))
    const deltas = deltaMachine({
      design,
      stated: {byPage: {}},
      hints,
      observed: [measure(styled(COLUMN))],
      pairs: edges,
      standings: edges.map(standing),
      region: REGION,
    }).deltas

    expect(
      deltas.map((delta) => [delta.pair.left.key, delta.stands, delta.honoured]),
      'a page laid out as a column departs from all three design nodes stating a row; between the one that reports it and the two that do not stand the confidence the edge already carried and, on the third, the newsletter run\u2019s own ballots, where the <path> the pairing seated the Buttons node on agreed with its box at 0.278 against the <button> at 0.696 and won on family alone',
    ).toEqual([
      ['0:1', 'confident', 'violated'],
      ['0:2', 'unconfident', 'advisory'],
      ['0:3', 'outscored', 'advisory'],
    ])
    expect(
      deltas.map((delta) => delta.observed),
      'the reading is kept on the unconfident and the outscored one too, so a departure the pairing cannot be read against is still there to be read and is not filtered out of existence',
    ).toEqual([COLUMN_READING, COLUMN_READING, COLUMN_READING])
  })

  it('rests no verdict on either end of a cover that seats two design nodes on one page element, because the paint of that element answers both statements and neither is the element itself', () => {
    const anchored = {id: 'dom:0', level: COVER_ANCHOR}
    const anchors: Edge = {...pairedTo('0:1', '0'), confidence: CONFIDENT_ENOUGH_TO_SCORE, cover: anchored}
    const joined: Edge = {
      ...pairedTo('0:2', '0'),
      confidence: CONFIDENT_ENOUGH_TO_SCORE,
      relation: 'part-of',
      reason: {by: 'carried', from: {model: 'dom', key: '0'}},
      cover: {id: 'dom:0', level: COVER_JOINED},
    }
    const edges: readonly Edge[] = [anchors, joined]
    const hints = edges.map((edge) => flows({design: edge.left.key, target: '0'}))
    const deltas = deltaMachine({
      design,
      stated: {byPage: {}},
      hints,
      observed: [measure(styled(COLUMN))],
      pairs: edges,
      standings: edges.map(standing),
      region: REGION,
    }).deltas

    expect(
      deltas.map((delta) => [delta.pair.left.key, delta.stands, delta.honoured]),
      'features /features, one pairing read twice: revisions 401 and 415 both score 0.9231485755932222 over 36 seats, 2071:11929 anchoring the inner div with 2071:11930 carried onto it and the outer card seating nothing. At 401 three readings of 2071:11929 stood confident and violated on that shared element, a border-color of oklch(0.1296 0.0274 261.69) against the 1px --border the design states, a 40px padding and a filled width, all placed at features.tsx:68 while features.tsx:67 drew exactly that stroke. At 415 the three answer covered, departures fall from 5 to 2 and 12 readings answer covered. Being the anchor is no evidence that the paint is this node\u2019s and not the other\u2019s',
    ).toEqual([
      ['0:1', 'covered', 'advisory'],
      ['0:2', 'covered', 'advisory'],
    ])
    expect(
      deltas.map((delta) => delta.observed),
      'both readings are kept, so a design node the page element only holds a part of is still reported and is not filtered out of existence',
    ).toEqual([COLUMN_READING, COLUMN_READING])
  })

  const A_NEAR_TIE_THE_ASSIGNMENT_FORCED = 0
  const A_COVER_JOIN = 0.187

  const says = (node: string): Hint => ({
    kind: 'text',
    target: {model: 'dom', key: '0'},
    design: {model: 'fom', key: node},
    says: 'Pick the plan that fits',
    renders: 'PICK THE PLAN THAT FITS',
    difference: 'different-words',
  })

  const tentatively = (edge: Edge): StandingEntry => ({
    at: edgeStanding(edge),
    standing: {state: 'tentative', edge, runs: 1},
  })

  const THE_WORDS_THE_PAGE_RENDERS = 'PICK THE PLAN THAT FITS'

  const stating = (node: FomNode): FomNode => ({
    ...node,
    text: {
      content: 'Pick the plan that fits',
      typography: {
        family: 'Inter',
        weight: 400,
        size: 14,
        lineHeight: null,
        letterSpacing: null,
        italic: null,
        style: null,
        postScript: null,
        capHeight: null,
        baseline: null,
      },
      case: 'original',
      align: null,
    },
  })

  const AS_BIG_AS_THE_PAGE_NODE: Box = {x: 0, y: 0, w: 600, h: 72}

  const WORDED = stating(sized('0:1', AS_BIG_AS_THE_PAGE_NODE))

  const SMALLER_THAN_THE_PAGE_NODE = stating(slot('0:2', 16, 224))

  const BIGGER_THAN_THE_PAGE_NODE = stating(sized('0:8', {x: 0, y: 0, w: 900, h: 120}))

  const doubted: Tree<FomNode> = {
    root: WORDED,
    byKey: {
      '0:1': WORDED,
      '0:2': SMALLER_THAN_THE_PAGE_NODE,
      '0:3': SMALLER_THAN_THE_PAGE_NODE,
      '0:4': WORDED,
      '0:5': WORDED,
      '0:6': WORDED,
      '0:7': SMALLER_THAN_THE_PAGE_NODE,
      '0:8': BIGGER_THAN_THE_PAGE_NODE,
    },
  }

  const rendering = (words: string): Measured => {
    const top: DomNode = {...root, rendered: words}
    return {...measure(styled(COLUMN)), dom: {root: top, byKey: {'0': top, '1': left, '2': right}}}
  }

  const joinedTo = (node: string): Edge => ({
    ...pairedTo(node, '0'),
    relation: 'part-of',
    reason: {by: 'carried', from: {model: 'dom', key: '0'}},
    margin: A_COVER_JOIN,
    cover: {id: 'dom:0', level: COVER_JOINED},
  })

  it('names which doubt a departure rests on rather than folding every doubt into one word, and asks of each doubt whether it bears on this reading: every member of a cover that seats several design nodes on one page element says covered, anchor and join alike, a near-tie that took another size of thing says tentative whatever the reading reads off it and in either direction, a pair outside any cover whose boxes agree carries its verdict however the pairing arrived at it, and the reading is kept and still reported in every case', () => {
    const settled = pairedTo('0:1', '0')
    const swallowed = {...pairedTo('0:2', '0'), margin: A_NEAR_TIE_THE_ASSIGNMENT_FORCED}
    const joinedElsewhere = joinedTo('0:3')
    const agreeingNearTie = {...pairedTo('0:5', '0'), margin: A_NEAR_TIE_THE_ASSIGNMENT_FORCED}
    const joinedOnTheSameBox = joinedTo('0:6')
    const anchorsWhatWasJoined: Edge = {...joinedTo('0:7'), cover: {id: 'dom:0', level: COVER_ANCHOR}}
    const tookSomethingItHolds = {...pairedTo('0:8', '0'), margin: A_NEAR_TIE_THE_ASSIGNMENT_FORCED}
    const edges: readonly Edge[] = [
      settled,
      swallowed,
      joinedElsewhere,
      agreeingNearTie,
      joinedOnTheSameBox,
      anchorsWhatWasJoined,
      tookSomethingItHolds,
    ]
    const standings = [
      standing(settled),
      tentatively(swallowed),
      standing(joinedElsewhere),
      tentatively(agreeingNearTie),
      standing(joinedOnTheSameBox),
      standing(anchorsWhatWasJoined),
      tentatively(tookSomethingItHolds),
    ]
    const mapping = reviveMapping({edges, standings, revision: 'r1', fingerprints: null})
    const page = rendering(THE_WORDS_THE_PAGE_RENDERS)
    const worded = readDeltas({
      design: doubted,
      hints: edges.map((edge) => says(edge.left.key)),
      mapping,
      page,
      region: REGION,
    })
    const asLaidOut = readDeltas({
      design: doubted,
      hints: edges.map((edge) => flows({design: edge.left.key, target: '0'})),
      mapping,
      page,
      region: REGION,
    })

    expect(
      worded.map((delta) => [delta.pair.left.key, delta.stands, delta.honoured]),
      'seven design nodes state the same words against the same 600x72 page node rendering other words. The three that belong to the cover on that element say covered, anchors and joins alike: the element renders one set of words and three design nodes claim them, and being the pair the assignment decided is no evidence either way. Measured on features /features revision 401, where the anchor 2071:11929 kept its verdict on an element shared with 2071:11930 and wrote three violated departures off it at features.tsx:68, while features.tsx:67 beside it drew exactly the 1px --border the design states and seated nothing. The two near-ties stay tentative, one 224x40 inside the page box and one 900x120 holding it, and the pair outside any cover whose box is the page box keeps its verdict',
    ).toEqual([
      ['0:1', 'confident', 'violated'],
      ['0:2', 'tentative', 'advisory'],
      ['0:3', 'covered', 'advisory'],
      ['0:5', 'confident', 'violated'],
      ['0:6', 'covered', 'advisory'],
      ['0:7', 'covered', 'advisory'],
      ['0:8', 'tentative', 'advisory'],
    ])
    expect(
      asLaidOut.map((delta) => [delta.pair.left.key, delta.stands, delta.honoured]),
      'asked instead what the element is laid out as, the same two near-ties say tentative and for the same reason, which is the point: the doubt is about the pair and not about what is being read off it, so it answers identically here and above, the three members of the cover answer covered on a box reading as they did on a worded one, because one box cannot be three design nodes laid out, and the near-tie outside the cover whose design box is the page box to the pixel is reading the right box and keeps its verdict',
    ).toEqual([
      ['0:1', 'confident', 'violated'],
      ['0:2', 'tentative', 'advisory'],
      ['0:3', 'covered', 'advisory'],
      ['0:5', 'confident', 'violated'],
      ['0:6', 'covered', 'advisory'],
      ['0:7', 'covered', 'advisory'],
      ['0:8', 'tentative', 'advisory'],
    ])
    expect(
      [...worded, ...asLaidOut].map((delta) => delta.observed),
      'a departure on a doubted pair is qualified and never hidden, because a real departure can sit on a doubted pair too and dropping it would buy a quieter false count with a true finding',
    ).toEqual([
      ...Array.from({length: edges.length}, () => 'PICK THE PLAN THAT FITS'),
      ...Array.from({length: edges.length}, () => COLUMN_READING),
    ])
  })

  const SPACED = {token: '--space-4', as: 'var(--space-4)'} as const

  const spacedStyle: CssomNode = {
    key: '0',
    fingerprint: null,
    declarations: [declared('column-gap', '140px'), declared('padding-top', '24px')],
    properties: {'column-gap': '140px', 'padding-top': '24px'},
    container: null,
  }

  const spacingHints: readonly Hint[] = [
    {kind: 'gap', target: {model: 'dom', key: '0'}, design: {model: 'fom', key: '0:1'}, amount: SPACED, axis: 'row'},
    {
      kind: 'pad',
      target: {model: 'dom', key: '0'},
      design: {model: 'fom', key: '0:1'},
      top: SPACED,
      right: 'unstated',
      bottom: 'unstated',
      left: 'unstated',
    },
  ]

  const NO_STATED: StatedTree = {byPage: {}}

  const spacedInside = (inside: number): Spacing => ({inside, around: 0, contained: false})

  const spacedAround = (around: number): Spacing => ({inside: 0, around, contained: false})

  const statedLength = (input: {
    readonly property: string
    readonly design: number
    readonly page: number
  }): Stated => ({
    design: {model: 'fom', key: '0:1'},
    page: {model: 'dom', key: '0'},
    channel: 'length',
    property: input.property,
    spacing:
      input.property === GAP_PROPERTY ? {design: spacedInside(input.design), page: spacedInside(input.page)} : null,
    inset:
      input.property === GAP_PROPERTY ? null : {design: spacedAround(input.design), page: spacedAround(input.page)},
    size: null,
    share: null,
    separation: null,
    paint: null,
    words: null,
  })

  const statedLengths = (
    held: Readonly<Record<string, {readonly design: number; readonly page: number}>>,
  ): StatedTree => ({
    byPage: {
      '0': Object.fromEntries(
        Object.entries(held).map(([property, lengths]) => [property, statedLength({property, ...lengths})]),
      ),
    },
  })

  const A_GAP_THE_DESIGN_PAINTS_BEHIND_AND_THE_PAGE_DOES_NOT: StatedTree = {
    byPage: {
      '0': {
        gap: {
          ...statedLength({property: GAP_PROPERTY, design: 140, page: 141}),
          spacing: {design: {inside: 140, around: 0, contained: true}, page: spacedInside(141)},
        },
      },
    },
  }

  const spacingDeltas = (input: {
    readonly stated: StatedTree
    readonly hints?: readonly Hint[]
    readonly style?: CssomNode
  }): readonly Delta[] => {
    const edges = [pairedTo('0:1', '0')]
    const built = measure(input.style ?? spacedStyle)
    return deltaMachine({
      design,
      stated: input.stated,
      hints: input.hints ?? spacingHints,
      observed: [built],
      pairs: edges,
      standings: edges.map(standing),
      region: REGION,
    }).deltas
  }

  it('scores each hint against the property it names, so a card that keeps its padding while its gap flips answers violated for the gap and honoured for the padding, answers the other way round when the padding is the side that flipped, and answers advisory when the padding side it asks about was never compared', () => {
    expect(
      spacingDeltas({
        stated: statedLengths({gap: {design: 16, page: 140}, 'padding-top': {design: 24, page: 24}}),
      }),
    ).toMatchObject([
      {hint: {kind: 'gap'}, honoured: 'violated'},
      {hint: {kind: 'pad'}, honoured: 'honoured'},
    ])
    expect(
      spacingDeltas({
        stated: statedLengths({gap: {design: 140, page: 140}, 'padding-top': {design: 8, page: 24}}),
      }),
    ).toMatchObject([
      {hint: {kind: 'gap'}, honoured: 'honoured'},
      {hint: {kind: 'pad'}, honoured: 'violated'},
    ])
    expect(
      spacingDeltas({
        stated: statedLengths({gap: {design: 16, page: 140}}),
      }),
      'the stated reading holds a length for the gap and none for the padding side, so the gap is scored against its 16px against 140px and the padding side reaches no verdict rather than borrowing the gap it sits beside',
    ).toMatchObject([
      {hint: {kind: 'gap'}, honoured: 'violated'},
      {hint: {kind: 'pad'}, honoured: 'advisory'},
    ])
  })

  const paddedStyle: CssomNode = {
    key: '0',
    fingerprint: null,
    declarations: [declared('padding', '32px')],
    properties: {padding: '32px'},
    container: null,
  }

  const padHint = (sides: {readonly top?: Spaced; readonly left?: Spaced}): readonly Hint[] => [
    {
      kind: 'pad',
      target: {model: 'dom', key: '0'},
      design: {model: 'fom', key: '0:1'},
      top: sides.top ?? 'unstated',
      right: 'unstated',
      bottom: 'unstated',
      left: sides.left ?? 'unstated',
    },
  ]

  it('honours an amount by the length it names rather than by how the two sides group, so a stated none against a rendered 32px is violated however they group, a token whose length the page keeps is honoured even where the grouping flipped, a relation that names no length is still decided by grouping alone, and a pad hint answers for the worst of the sides it names', () => {
    expect(
      spacingDeltas({
        stated: statedLengths({'padding-top': {design: 0, page: 32}}),
        hints: padHint({top: 'none'}),
        style: paddedStyle,
      }),
    ).toMatchObject([{hint: {kind: 'pad'}, honoured: 'violated', observed: '32px'}])

    expect(
      agreementAt({
        agreements: scoreAgreements(A_GAP_THE_DESIGN_PAINTS_BEHIND_AND_THE_PAGE_DOES_NOT),
        key: '0',
        property: GAP_PROPERTY,
      }),
      'the grouping difference the next assertion is about is read off this stated reading rather than declared beside it, so a fixture that stopped stating one would fail here instead of quietly proving that a thing which agrees scores as agreeing',
    ).toBe('differs')
    expect(
      spacingDeltas({stated: A_GAP_THE_DESIGN_PAINTS_BEHIND_AND_THE_PAGE_DOES_NOT}),
      'the design paints a region behind this gap and the page paints none, so the two sides group differently and scoreAgreements reads differs off this very stated reading, and the 140px the design names against the 141px the page lays out is still honoured, because the hint named a length and the length is what answers it',
    ).toMatchObject([
      {hint: {kind: 'gap'}, honoured: 'honoured'},
      {hint: {kind: 'pad'}, honoured: 'advisory'},
    ])

    const relates: readonly Hint[] = [
      {kind: 'gap', target: {model: 'dom', key: '0'}, design: {model: 'fom', key: '0:1'}, amount: 'equal', axis: 'row'},
    ]

    expect(
      spacingDeltas({
        stated: statedLengths({gap: {design: 16, page: 140}}),
        hints: relates,
      }),
    ).toMatchObject([{hint: {kind: 'gap'}, honoured: 'honoured'}])

    expect(
      spacingDeltas({
        stated: statedLengths({'padding-top': {design: 32, page: 32}, 'padding-left': {design: 8, page: 32}}),
        hints: padHint({top: SPACED, left: SPACED}),
        style: paddedStyle,
      }),
    ).toMatchObject([{hint: {kind: 'pad'}, honoured: 'violated', observed: '32px'}])

    expect(spacingDeltas({stated: NO_STATED})).toMatchObject([
      {hint: {kind: 'gap'}, honoured: 'advisory'},
      {hint: {kind: 'pad'}, honoured: 'advisory'},
    ])
  })

  const shorthandStyle: CssomNode = {
    key: '0',
    fingerprint: null,
    declarations: [declared('padding', '24px')],
    properties: {padding: '24px'},
    container: null,
  }

  const escaped: readonly Hint[] = [
    {
      kind: 'escape',
      target: {model: 'dom', key: '0'},
      design: {model: 'fom', key: '0:1'},
      property: 'padding-left',
      states: {authored: 'nothing-nameable'},
      built: {authored: 'nothing-nameable'},
      read: null,
      departure: null,
      why: 'no token the project names carries what the design states here',
    },
  ]

  const escapeDeltas = (stated: StatedTree): readonly Delta[] => {
    const edges = [pairedTo('0:1', '0')]
    const built = measure(shorthandStyle)
    return deltaMachine({
      design,
      stated,
      hints: escaped,
      observed: [built],
      pairs: edges,
      standings: edges.map(standing),
      region: REGION,
    }).deltas
  }

  it('reads the padding a style states as the shorthand alone, so the length the design states for the side is scored against it and reported rather than left advisory with nothing observed', () => {
    expect(escapeDeltas(statedLengths({'padding-left': {design: 24, page: 24}}))).toMatchObject([
      {hint: {kind: 'escape'}, honoured: 'honoured', observed: '24px'},
    ])
    expect(escapeDeltas(statedLengths({'padding-left': {design: 8, page: 24}}))).toMatchObject([
      {hint: {kind: 'escape'}, honoured: 'violated', observed: '24px'},
    ])
  })

  it('reports what the page states for an escape whose design side this run did not measure, and leaves the verdict advisory rather than scoring it against a length nobody read', () => {
    expect(
      escapeDeltas(NO_STATED),
      'an escape carries no pixel of its own, so where the stated tree holds no length for its property there is nothing to score it against',
    ).toMatchObject([{hint: {kind: 'escape'}, honoured: 'advisory', observed: '24px'}])
  })
})
