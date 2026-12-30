import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Tree} from '../../src/model/tree.js'
import type {Box} from '../../src/model/geometry.js'
import {mappedTo, pairedTo} from '../utils/paired.js'
import {GrowthSchema} from '../../src/hints/growth.js'
import type {Region} from '../../src/tools/schemas.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {readHints} from '../../src/hints/hint-reader.js'
import {readDeltas} from '../../src/check/read-deltas.js'
import type {Declaration} from '../../src/model/declaration.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {harvestCss, readDialect} from '../../src/vocabulary/css-harvest.js'
import type {AutoLayout, CssomNode, DomNode, FomNode, FomSizing, Measured} from '../../src/model/nodes.js'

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
    ink: null,
    variants: {},
    clips: null,
    radius: null,
    children: [],
  })

  const A_ROW_WHOSE_ALIGNMENT_THE_DESIGN_STATES_NOTHING_FOR: AutoLayout = {
    axis: 'row',
    gap: null,
    padding: {top: 0, right: 0, bottom: 0, left: 0},
    align: 'start',
    justify: 'start',
    wrap: false,
    grow: false,
  }

  const holding = (input: {readonly child: FomNode; readonly width: number; readonly besideIt: number}): FomNode => ({
    ...drawn(null),
    key: 'holder',
    name: 'Row',
    box: {x: 0, y: 0, w: input.width, h: 240},
    autoLayout: input.besideIt === 0 ? null : A_ROW_WHOSE_ALIGNMENT_THE_DESIGN_STATES_NOTHING_FOR,
    children: [
      input.child,
      ...Array.from({length: input.besideIt}, (_unused, index) => ({...drawn(null), key: `beside-${String(index)}`})),
    ],
  })

  const laidOut = (width: number): DomNode => ({
    key: '0',
    fingerprint: null,
    tag: 'div',
    box: {...COLUMN, w: width},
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

  const grownIn = (hints: readonly Hint[]): readonly Hint[] => hints.filter((hint) => hint.kind === 'growth')

  const read = (input: {
    readonly sizing: FomSizing | null
    readonly declarations: readonly Declaration[]
    readonly alone?: boolean
    readonly held?: number
    readonly measures?: number
    readonly besideIt?: number
  }) => {
    const edges = [pairedTo('0:1', '0')]
    const mapping = mappedTo(edges)
    const column = drawn(input.sizing)
    const holder =
      input.alone === true ? null : holding({child: column, width: input.held ?? 1440, besideIt: input.besideIt ?? 0})
    const design: Tree<FomNode> =
      holder === null ? {root: column, byKey: {'0:1': column}} : {root: holder, byKey: {'0:0': holder, '0:1': column}}
    const root = laidOut(input.measures ?? COLUMN.w)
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
    return {hints: grownIn(hints), all: hints, deltas: deltas.filter((delta) => delta.hint.kind === 'growth')}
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
        discriminates: true,
        authored: {authored: 'utility', utility: 'lg:w-[368px]'},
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
    const other = read({sizing: FIXES, declarations: [declaring('100%')], measures: COLUMN.w * 2})
    expect(other.hints).toMatchObject([{axis: 'width', states: 'fixed', builds: 'fill'}])
    expect(
      other.deltas,
      'the page fills to twice the length the design fixes, so the two state different pixels and the reading stands behind the difference',
    ).toMatchObject([{honoured: 'violated', observed: 'a width that fills what its parent leaves it'}])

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

  it('answers advisory where the length the design fixes is the length the page measures, and keeps the departure where the page measures another', () => {
    const snug = read({sizing: FIXES, declarations: [declaring('100%')], held: COLUMN.w, measures: COLUMN.w})
    expect(
      snug.hints,
      'the reading is reported and never dropped, and says in discriminates that it tells the two sides apart nowhere',
    ).toMatchObject([{axis: 'width', states: 'fixed', builds: 'fill', discriminates: false}])
    expect(
      snug.hints.flatMap((hint) =>
        Object.entries(hint).filter(([, said]) => typeof said === 'string' && said.includes(' ')),
      ),
      'the reading is the values it carries and no sentence of its own, so what discriminates false means is read once in the skill rather than at every departure',
    ).toEqual([])
    expect(
      snug.deltas,
      'a reading that discriminates nothing is advisory, so it is no departure and no region stays unfinished on it',
    ).toMatchObject([{honoured: 'advisory', observed: 'a width that fills what its parent leaves it'}])

    const absolute = read({
      sizing: FIXES,
      declarations: [declaring('100%', '.w-full')],
      held: COLUMN.w * 2,
      besideIt: 2,
      measures: COLUMN.w,
    })
    expect(
      absolute.hints,
      'a design whose parent is twice as wide and lays two siblings out beside it still states the pixel the page measures, so the lengths are what the reading answers on and nothing in the design tree decides it',
    ).toMatchObject([{states: 'fixed', builds: 'fill', discriminates: false}])
    expect(absolute.deltas).toMatchObject([{honoured: 'advisory'}])

    const hugs = read({
      sizing: {h: 'hug', v: null},
      declarations: [declaring('368px')],
      held: COLUMN.w,
      measures: COLUMN.w,
    })
    expect(
      hugs.hints,
      'a design that states a rule where the page writes a number discriminates whatever the parent is as long as',
    ).toMatchObject([{states: 'hug', builds: 'fixed', discriminates: true}])
    expect(hugs.deltas).toMatchObject([{honoured: 'violated'}])

    const shared = read({
      sizing: FIXES,
      declarations: [declaring('100%')],
      held: COLUMN.w * 2,
      measures: COLUMN.w * 2,
    })
    expect(
      shared.hints,
      'a page whose rule arrives at another length than the one the design fixes states other pixels, so it discriminates',
    ).toMatchObject([{states: 'fixed', builds: 'fill', discriminates: true}])
    expect(shared.deltas).toMatchObject([{honoured: 'violated'}])
    expect(
      shared.all.filter((hint) => hint.kind === 'pad' || hint.kind === 'gap'),
      'the design states no padding and no gap of its own here, so neither term is minted beside this reading',
    ).toEqual([])
    expect(
      shared.all.filter((hint) => hint.kind === 'reach'),
      'the length itself differs, so the axis is read again at the node it is written on and that reading is where the difference is answered',
    ).toMatchObject([{kind: 'reach', axis: 'width'}])
    expect(
      shared.hints.flatMap((hint) =>
        Object.entries(hint).filter(([, said]) => typeof said === 'string' && said.includes(' ')),
      ),
      'and it names no term beside it in prose either, so a reader goes to the readings for the terms and never to a sentence that promised one',
    ).toEqual([])
  })

  it('reads the same box the same way whichever utility the page wrote it with, because the lengths are what it compares', () => {
    const SAME_BOX = {held: COLUMN.w * 2, besideIt: 2, measures: COLUMN.w} as const

    const stretched = read({sizing: FIXES, declarations: [declaring('100%', '.w-full')], ...SAME_BOX})
    const inset = read({sizing: FIXES, declarations: [], ...SAME_BOX})

    expect(
      stretched.deltas.filter((delta) => delta.honoured === 'violated'),
      'the page states left-0 w-full and arrives at the pixel the design fixes, so there is no departure',
    ).toEqual([])
    expect(
      inset.deltas.filter((delta) => delta.honoured === 'violated'),
      'inset-x-0 is the same box by the same rule, and it is no departure either',
    ).toEqual([])
  })

  it('says nothing where either side states nothing, because an unread growth and an unauthored width establish neither a departure nor an agreement', () => {
    const unread = read({sizing: null, declarations: [declaring('368px', String.raw`.lg\:w-\[368px\]`)]})
    expect(
      unread.hints,
      'a design source that withholds the growth states nothing for the page to depart from',
    ).toEqual([])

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

describe('a width the project states as a count of its own spacing token', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const PROJECT_CSS = [
    ':root { --spacing: 0.25rem }',
    '.size-4 { width: calc(var(--spacing) * 4); height: calc(var(--spacing) * 4) }',
    '.p-4 { padding: calc(var(--spacing) * 4) }',
    '.h-auto { height: auto }',
  ].join('\n')

  const SPOKEN: Dialect = readDialect(harvestCss({source: 'styles.css', css: PROJECT_CSS, from: 'parsed'}))

  const NO_STAMPS: readonly PageStamp[] = []

  const COLUMN: Box = {x: 0, y: 0, w: 16, h: 16}

  const drawn = (sizing: FomSizing | null): FomNode => ({
    key: 'icon',
    fingerprint: null,
    name: 'Check',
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
    ink: null,
    variants: {},
    clips: null,
    radius: null,
    children: [],
  })

  const holding = (child: FomNode): FomNode => ({
    ...drawn(null),
    key: 'row',
    name: 'Row',
    box: {x: 0, y: 0, w: 390, h: 240},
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

  const declaring = (input: {readonly value: string; readonly selector: string}): Declaration => ({
    property: 'width',
    value: input.value,
    authored: input.value,
    specificity: [0, 1, 0],
    order: 164,
    selector: input.selector,
  })

  const read = (input: {readonly sizing: FomSizing; readonly declaration: Declaration}) => {
    const edges = [pairedTo('0:1', '0')]
    const mapping = mappedTo(edges)
    const column = drawn(input.sizing)
    const holder = holding(column)
    const design: Tree<FomNode> = {root: holder, byKey: {'0:0': holder, '0:1': column}}
    const root = laidOut()
    const page = {root, byKey: {'0': root}}
    const style: CssomNode = {
      key: '0',
      fingerprint: null,
      declarations: [input.declaration],
      properties: {display: 'block'},
      container: null,
    }
    const cssom = {root: style, byKey: {'0': style}}
    const measured: Measured = {
      width: 390,
      interval: {from: 390, to: 390, fromEdge: 'range', toEdge: 'range'},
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
      dialect: SPOKEN,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    const deltas = readDeltas({design, hints, mapping, page: measured, region: REGION})
    const onTheAxis = (hint: Hint): boolean =>
      (hint.kind === 'growth' && hint.axis === 'width') || (hint.kind === 'escape' && hint.property === 'width')
    return {hints: hints.filter(onTheAxis), deltas}
  }

  const COUNTED = 'calc(var(--spacing) * 4)'

  it('names it the length it is, so neither side escapes and the page is answered under the class the project wrote', () => {
    expect(
      SPOKEN.scale,
      'the project states its spacing scale as one token every spacing utility counts off, so a count of it is this project speaking',
    ).toEqual({name: '--spacing', value: '0.25rem', px: 4})

    const bothFix = read({sizing: {h: 'fixed', v: null}, declaration: declaring({value: COUNTED, selector: '.size-4'})})
    expect(
      bothFix.hints,
      'a count of the project\u2019s own spacing token is a length fixed at the node, so a design that fixes the width departs nowhere and nothing escapes',
    ).toEqual([])

    const hugs = read({sizing: {h: 'hug', v: null}, declaration: declaring({value: COUNTED, selector: '.size-4'})})
    expect(hugs.hints, 'where the design hugs instead, the two arrive differently and that is a growth').toEqual([
      {
        kind: 'growth',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        axis: 'width',
        states: 'hug',
        builds: 'fixed',
        discriminates: true,
        authored: {authored: 'utility', utility: 'size-4'},
      },
    ])
    expect(
      hugs.hints.flatMap((hint) => (hint.kind === 'growth' ? [hint.authored.authored] : [])),
      'the name is the utility the project writes, not a variable the design bound, and the two do not read alike',
    ).toEqual(['utility'])
    expect(
      hugs.deltas.filter((delta) => delta.hint.kind === 'growth'),
      'and the check reads the same value the same way, so the hint it scores is the one the reader minted',
    ).toMatchObject([{honoured: 'violated', observed: 'a width that is a length fixed at the node itself'}])
  })

  it('still escapes a word the project states that names no fill, no hug and no length of its own', () => {
    const relative = read({sizing: {h: 'hug', v: null}, declaration: declaring({value: 'auto', selector: '.h-auto'})})
    expect(relative.hints, 'auto grows by the box it sits in, which is neither of the three').toMatchObject([
      {
        kind: 'escape',
        property: 'width',
        built: {authored: 'utility', utility: 'h-auto'},
        departure: null,
      },
    ])
  })
})
