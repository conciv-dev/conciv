import {describe, expect, it} from 'vitest'
import type {Hint} from '../../src/hints/hint.js'
import type {Tree} from '../../src/model/tree.js'
import type {Box} from '../../src/model/geometry.js'
import {mappedTo, pairedTo} from '../utils/paired.js'
import type {Region} from '../../src/tools/schemas.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {readHints} from '../../src/hints/hint-reader.js'
import {readDeltas} from '../../src/check/read-deltas.js'
import type {Typography} from '../../src/model/typography.js'
import {ReachSchema, SquareSchema} from '../../src/hints/reach.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import type {CssomNode, DomNode, FomKind, FomNode, FomSizing, Measured} from '../../src/model/nodes.js'

describe('a length the design fixes is answered with the padding step that comes to it, and a box as big as its contents states nothing', () => {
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
      {
        name: '--control-square',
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

  const utility = (className: string, property: string, px: number) => ({
    className,
    property,
    value: `${String(px)}px`,
    condition: '',
    roles: [] as never[],
    px,
    source: 'utilities.css',
  })

  const PLAIN_TAILWIND: Dialect = {
    tokens: [],
    utilities: [
      {...utility('py-2', 'padding-block', 8), roles: ['spacing']},
      {...utility('px-2', 'padding-inline', 8), roles: ['spacing']},
      {...utility('w-6', 'width', 24), roles: ['size']},
      {...utility('h-6', 'height', 24), roles: ['size']},
    ],
    scale: null,
    authored: () => null,
    containerQueries: false,
  }

  const SQUARED_BY_TAILWIND: Dialect = {
    ...PLAIN_TAILWIND,
    utilities: [
      {...utility('size-6', 'width', 24), roles: ['size']},
      {...utility('size-6', 'height', 24), roles: ['size']},
    ],
  }

  const NAMES_NOTHING: Dialect = {
    tokens: [],
    utilities: [],
    scale: null,
    authored: () => null,
    containerQueries: false,
  }

  const NO_STAMPS: readonly PageStamp[] = []

  const FIXED_BOTH: FomSizing = {h: 'fixed', v: 'fixed'}

  const TYPE: Typography = {
    family: 'Inter',
    weight: 400,
    size: 16,
    lineHeight: 20,
    letterSpacing: 0,
    italic: null,
    style: null,
    postScript: null,
    capHeight: 12,
    baseline: null,
  }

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
    ink: null,
    variants: {},
    clips: null,
    radius: null,
    children: [],
  })

  const WORDS: Box = {x: 8, y: 8, w: 100, h: 20}

  const saying = (type: Typography | null): FomNode => ({
    ...drawn(WORDS, null, type === null ? 'vector' : 'text'),
    key: 'words',
    name: 'Label',
    text: type === null ? null : {content: 'Buy', typography: type, case: 'original', align: null},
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
    readonly type?: Typography | null
    readonly dialect?: Dialect
    readonly holds?: readonly Box[]
    readonly childless?: boolean
  }) => {
    const edges = [pairedTo('0:1', '0')]
    const mapping = mappedTo(edges)
    const type = input.type === undefined ? TYPE : input.type
    const column: FomNode = {
      ...drawn(input.states, input.sizing, input.kind ?? 'frame'),
      children: input.childless === true ? [] : [saying(type)],
    }
    const holder = input.within === undefined ? null : holding(input.within, column)
    const design: Tree<FomNode> =
      holder === null ? {root: column, byKey: {'0:1': column}} : {root: holder, byKey: {'0:0': holder, '0:1': column}}
    const held = (input.holds ?? []).map((box, at): DomNode => ({...laidOut(box), key: `held-${String(at)}`}))
    const root = {...laidOut(input.lays), children: held}
    const page = {root, byKey: Object.fromEntries([root, ...held].map((node) => [node.key, node] as const))}
    const cssom = styled(input.properties ?? {})
    const measured: Measured = {
      width: 375,
      interval: {from: 375, to: 375, fromEdge: 'range', toEdge: 'range'},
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
      dialect: input.dialect ?? SPACED_BY_TOKEN,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    const deltas = readDeltas({design, hints, mapping, page: measured, region: REGION})
    return {hints, deltas}
  }

  const LENGTH_IN_PROSE = /\d+(\.\d+)?(px|pt|rem|in|cm|mm)/

  const namesALength = (hints: readonly Hint[]): readonly string[] =>
    hints.flatMap((hint) => (LENGTH_IN_PROSE.test(JSON.stringify(hint)) ? [hint.kind] : []))

  const NOTHING_TO_SUM =
    'the page lays this node out at a length the design does not state, and one of the two sides holds nothing with an area along that axis, so its length is no sum of terms this reader can take apart and the difference is placed in none of them: the cause is not in anything this reading can name, and no length is handed over for it'

  const PADDED_TO_116_BY_36: Box = {x: 0, y: 0, w: 116, h: 36}

  const LAYS_116_BY_36: Box = {x: 0, y: 0, w: 116, h: 36}

  const LAYS_140_BY_48: Box = {x: 0, y: 0, w: 140, h: 48}

  const TALLER: Box = {x: 0, y: 0, w: 116, h: 48}

  const LAYS_140_BY_36: Box = {x: 0, y: 0, w: 140, h: 36}

  const HELD_INSIDE_140: Box = {x: 8, y: 8, w: 124, h: 20}

  const HELD_INSIDE_140_BY_ANOTHER_STEP: Box = {x: 20, y: 8, w: 100, h: 20}

  it('says nothing about a column the page lays out at the length the design fixes', () => {
    const built = read({states: PADDED_TO_116_BY_36, lays: LAYS_116_BY_36, sizing: FIXED_BOTH})

    expect(built.hints, 'a page that lays a fixed box out at the length it states departs nowhere').toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('answers the padding that comes to the length in the name this project states for it, and reports which page property holds that length without ever stating it', () => {
    const built = read({states: PADDED_TO_116_BY_36, lays: TALLER, sizing: {h: 'hug', v: 'fixed'}})

    expect(built.hints).toMatchObject([
      {
        kind: 'reach',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        axis: 'height',
        pads: {names: 'stated', amount: {token: '--space-2', as: 'var(--space-2)'}},
      },
    ])
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: NOTHING_TO_SUM}])

    const clamped = read({
      states: PADDED_TO_116_BY_36,
      lays: TALLER,
      sizing: {h: 'hug', v: 'fixed'},
      properties: {'max-height': '48px'},
    })
    expect(
      clamped.deltas,
      'a page box held at a length by a clamp states a different fix from a wrong length, so the clamp is named beside the terms and its value is not',
    ).toMatchObject([
      {
        honoured: 'violated',
        observed: `${NOTHING_TO_SUM}, and the page holds that length with max-height, whose value is a length this reader hands over to nobody`,
      },
    ])
  })

  it('says nothing at a box as big as its contents, nor at one as big as its parent gives it, however far the page lays it from the design', () => {
    const hugging = read({states: PADDED_TO_116_BY_36, lays: LAYS_140_BY_48, sizing: {h: 'hug', v: 'hug'}})
    expect(hugging.hints, 'a hug is no assertion about a length, so a bigger page box is no departure').toEqual([])
    expect(hugging.deltas).toEqual([])

    const filling = read({states: PADDED_TO_116_BY_36, lays: LAYS_140_BY_48, sizing: {h: 'fill', v: 'fill'}})
    expect(filling.hints, 'a fill is a statement about the parent and not about a length').toEqual([])
    expect(filling.deltas).toEqual([])

    const unread = read({states: PADDED_TO_116_BY_36, lays: LAYS_140_BY_48, sizing: null})
    expect(unread.hints, 'a sizing no design source stated is unread, and unread is not a hug').toEqual([])
    expect(unread.deltas).toEqual([])
  })

  it('answers in the name the project states and in no other, so a project whose utilities are its vocabulary is answered in those and a project that names nothing is told so', () => {
    const tailwind = read({
      states: PADDED_TO_116_BY_36,
      lays: LAYS_140_BY_48,
      sizing: FIXED_BOTH,
      dialect: PLAIN_TAILWIND,
    })
    expect(
      tailwind.hints,
      'a plain Tailwind project pads in its own classes, so the padding that comes to the length is named in those and never in another project\u2019s',
    ).toMatchObject([
      {kind: 'reach', axis: 'width', pads: {names: 'stated', amount: {utility: 'px-2'}}},
      {kind: 'reach', axis: 'height', pads: {names: 'stated', amount: {utility: 'py-2'}}},
    ])

    const unnameable = read({
      states: PADDED_TO_116_BY_36,
      lays: LAYS_140_BY_48,
      sizing: FIXED_BOTH,
      dialect: NAMES_NOTHING,
    })
    expect(
      unnameable.hints.map((hint) => hint.kind),
      'a project that states no padding at all has no name to answer in, and the answer is the escape that says so rather than a number or another project\u2019s step',
    ).toEqual(['escape', 'escape'])
    expect(
      unnameable.hints.every((hint) => hint.kind !== 'escape' || hint.property.startsWith('padding')),
      'and the escape is about the padding that would come to the length, not about the length',
    ).toBe(true)
  })

  it('names no length in pixels anywhere in a finding, in the fields or in the prose a reader acts on', () => {
    const named = read({states: PADDED_TO_116_BY_36, lays: LAYS_140_BY_48, sizing: FIXED_BOTH})
    expect(
      namesALength(named.hints),
      'the name the project states carries no length, and neither does the reason',
    ).toEqual([])

    const unnameable = read({
      states: PADDED_TO_116_BY_36,
      lays: LAYS_140_BY_48,
      sizing: FIXED_BOTH,
      dialect: NAMES_NOTHING,
    })
    expect(namesALength(unnameable.hints), 'an answer that could name nothing states no length either').toEqual([])

    const overfull = read({states: {x: 0, y: 0, w: 116, h: 20}, lays: TALLER, sizing: FIXED_BOTH})
    expect(
      overfull.hints.filter((hint) => hint.kind === 'reach' && hint.axis === 'height'),
      'a length what it holds already fills is pinned at the node, and no padding comes to it',
    ).toMatchObject([{kind: 'reach', axis: 'height', pads: {names: 'holds-more-than-it-fixes'}}])
    expect(namesALength(overfull.hints)).toEqual([])
  })

  it('reads each axis on its own, and answers each with the terms that axis is a sum of', () => {
    const both = read({states: PADDED_TO_116_BY_36, lays: LAYS_140_BY_48, sizing: FIXED_BOTH})

    expect(
      both.hints,
      'the padding across the box and the padding along it are two decisions, and each axis that departs carries its own',
    ).toMatchObject([
      {kind: 'reach', axis: 'width', pads: {names: 'stated', amount: {token: '--space-2'}}},
      {kind: 'reach', axis: 'height', pads: {names: 'stated', amount: {token: '--space-2'}}},
    ])
    expect(
      both.deltas.map((delta) => [delta.hint.kind, delta.honoured, delta.observed]),
      'an axis is its own decision, so each one the page departs on is answered on that axis rather than folded into the worse of the two, and a page node that holds nothing is told there is no sum to take apart rather than handed the length it laid out',
    ).toEqual([
      ['reach', 'violated', NOTHING_TO_SUM],
      ['reach', 'violated', NOTHING_TO_SUM],
    ])
  })

  it('answers advisory where both sides arrive at the length from what they hold and the same padding, and keeps the departure where the page leaves another padding around it', () => {
    const sameStep = read({
      states: PADDED_TO_116_BY_36,
      lays: LAYS_140_BY_36,
      sizing: FIXED_BOTH,
      holds: [HELD_INSIDE_140],
    })

    expect(
      sameStep.hints,
      'the reading is reported and never dropped, and says in discriminates that it tells the two sides apart nowhere',
    ).toMatchObject([
      {
        kind: 'reach',
        axis: 'width',
        pads: {names: 'stated', amount: {token: '--space-2', as: 'var(--space-2)'}},
        discriminates: false,
      },
    ])
    expect(
      sameStep.hints.flatMap((hint) =>
        Object.entries(hint).filter(([, said]) => typeof said === 'string' && said.includes(' ')),
      ),
      'the reading is the values it carries and no sentence of its own, so what discriminates false means is read once in the skill rather than at every departure',
    ).toEqual([])
    expect(
      sameStep.deltas,
      'a reading that tells the two sides apart nowhere is advisory, so it is no departure and no region stays unfinished on it',
    ).toMatchObject([{honoured: 'advisory'}])
    expect(namesALength(sameStep.hints)).toEqual([])

    const otherStep = read({
      states: PADDED_TO_116_BY_36,
      lays: LAYS_140_BY_36,
      sizing: FIXED_BOTH,
      holds: [HELD_INSIDE_140_BY_ANOTHER_STEP],
    })
    expect(
      otherStep.hints,
      'a page that leaves another padding around what it holds arrives at that width another way, so the reading tells the two apart and stays a departure',
    ).toMatchObject([{kind: 'reach', axis: 'width', discriminates: true}])
    expect(otherStep.deltas).toMatchObject([{honoured: 'violated'}])
  })

  it('says nothing about a group, a vector or a text run, whose box is what is inside it rather than a length an author fixed', () => {
    const sizedIn = (hints: readonly Hint[]): readonly Hint[] =>
      hints.filter((hint) => hint.kind === 'reach' || hint.kind === 'square')

    for (const kind of ['group', 'vector', 'text', 'image'] as const) {
      const built = read({states: PADDED_TO_116_BY_36, lays: LAYS_140_BY_48, sizing: FIXED_BOTH, kind})
      expect(
        sizedIn(built.hints),
        `a ${kind} carries no sizing an author set, so the growth a design source reports there is the bounds of what is inside it`,
      ).toEqual([])
      expect(built.deltas.filter((delta) => sizedIn([delta.hint]).length > 0)).toEqual([])
    }
  })

  it('says nothing about a box the design does not hold itself, because a design that overruns its own parent asks the page for a length no page can lay out', () => {
    const overrun = read({
      states: {x: 0, y: 0, w: 116, h: 1200},
      lays: {x: 0, y: 0, w: 116, h: 1143},
      sizing: FIXED_BOTH,
      within: {x: 0, y: 0, w: 116, h: 1143},
    })
    expect(
      overrun.hints,
      'the design states a length inside a parent it draws shorter than that, so the page is asked for nothing',
    ).toEqual([])
    expect(overrun.deltas).toEqual([])

    const held = read({
      states: PADDED_TO_116_BY_36,
      lays: TALLER,
      sizing: {h: 'hug', v: 'fixed'},
      within: {x: 0, y: 0, w: 375, h: 240},
    })
    expect(held.hints, 'a fixed length its own parent holds is read as before').toMatchObject([
      {kind: 'reach', axis: 'height', pads: {names: 'stated'}},
    ])
  })

  it('states one name for both axes of a square that holds no text, and refuses a project that names the two axes separately', () => {
    const square = read({
      states: {x: 0, y: 0, w: 24, h: 24},
      lays: {x: 0, y: 0, w: 40, h: 40},
      sizing: FIXED_BOTH,
      type: null,
    })
    expect(
      square.hints,
      'a square that holds no text has nothing of its own to size it, which is the one length an author fixes at the node',
    ).toMatchObject([{kind: 'square', step: {token: '--control-square', as: 'var(--control-square)'}}])
    expect(namesALength(square.hints)).toEqual([])

    const bothAxes = read({
      states: {x: 0, y: 0, w: 24, h: 24},
      lays: {x: 0, y: 0, w: 40, h: 40},
      sizing: FIXED_BOTH,
      type: null,
      dialect: SQUARED_BY_TAILWIND,
    })
    expect(
      bothAxes.hints,
      'a project whose one class sizes both axes states that class, whatever it calls it',
    ).toMatchObject([{kind: 'square', step: {utility: 'size-6'}}])

    const oneAxis = read({
      states: {x: 0, y: 0, w: 24, h: 24},
      lays: {x: 0, y: 0, w: 40, h: 40},
      sizing: FIXED_BOTH,
      type: null,
      dialect: PLAIN_TAILWIND,
    })
    expect(
      oneAxis.hints,
      'a project that names the width and the height of that square separately names no one step for it, and a reader given one of the two would size a single axis',
    ).toMatchObject([{kind: 'escape', property: 'width'}])

    expect(
      ReachSchema.safeParse({
        kind: 'reach',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        axis: 'height',
        pads: {names: 'stated', amount: {utility: 'py-[13px]'}},
        discriminates: true,
      }).success,
      'a class that spells a length is a length wearing a name, and the vocabulary refuses it as it refuses the number',
    ).toBe(false)
    expect(
      SquareSchema.safeParse({
        kind: 'square',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        step: {utility: 'size-[24px]'},
      }).success,
    ).toBe(false)
  })

  it('reads the axis a text node fixes, which is a measure the page can only keep or break', () => {
    const kept = read({
      states: {x: 0, y: 0, w: 368, h: 96},
      lays: {x: 0, y: 0, w: 368, h: 48},
      sizing: {h: 'fixed', v: null},
      kind: 'text',
      childless: true,
    })

    expect(
      kept.hints,
      'a page that lays the measure out at the width the design fixes states nothing about that width, however tall the words come out',
    ).toEqual([])

    const broken = read({
      states: {x: 0, y: 0, w: 368, h: 96},
      lays: {x: 0, y: 0, w: 737, h: 48},
      sizing: {h: 'fixed', v: null},
      kind: 'text',
      childless: true,
    })

    expect(
      broken.hints,
      'and a page twice that wide is read, because a text node states its measure as much as a frame states its width',
    ).toMatchObject([{kind: 'reach', axis: 'width', pads: {names: 'unread'}, discriminates: true}])
    expect(broken.deltas).toMatchObject([{honoured: 'violated'}])
  })
})
