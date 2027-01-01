import {describe, expect, it} from 'vitest'
import {mappedTo, pairedTo} from '../utils/paired.js'
import type {Region} from '../../src/tools/schemas.js'
import type {Dialect} from '../../src/model/dialect.js'
import type {PageStamp} from '../../src/page/stamps.js'
import {readHints} from '../../src/hints/hint-reader.js'
import {readStated} from '../../src/check/stated-tree.js'
import {readDeltas} from '../../src/check/read-deltas.js'
import type {TextRun} from '../../src/model/typography.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {defersToTheSystem, type Drawn} from '../../src/hints/typeface.js'
import type {CssomNode, DomNode, FomNode, Measured} from '../../src/model/nodes.js'

describe('a typography the design states is read against the type the page renders', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [
      {
        name: '--text-sm',
        value: '0.875rem',
        scheme: 'any',
        condition: '',
        roles: ['font-size'],
        source: 'tokens.css',
        from: 'parsed',
      },
      {
        name: '--leading-tight',
        value: '14px',
        scheme: 'any',
        condition: '',
        roles: ['line-height'],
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

  type Stated = {
    readonly size: number
    readonly runs?: readonly TextRun[]
    readonly family?: string
    readonly weight?: number | null
    readonly lineHeight?: number | null
    readonly letterSpacing?: number | null
  }

  const designed = (stated: Stated) => {
    const size = stated.size
    const family = stated.family ?? 'Inter'
    const line: FomNode = {
      key: 'line',
      fingerprint: null,
      name: 'Label',
      kind: 'text',
      box: {x: 16, y: 16, w: 200, h: 40},
      text: {
        content: 'Starter',
        runs: stated.runs,
        case: 'original',
        align: null,
        typography: {
          family,
          weight: stated.weight === undefined ? 400 : stated.weight,
          size,
          lineHeight: stated.lineHeight === undefined ? size : stated.lineHeight,
          letterSpacing: stated.letterSpacing === undefined ? 0 : stated.letterSpacing,
          italic: null,
          style: null,
          postScript: null,
          capHeight: 0,
          baseline: 0,
        },
      },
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
    }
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
      autoLayout: null,
      reflow: null,
      sizing: null,
      constraints: null,
      variables: {},
      ink: null,
      variants: {},
      clips: null,
      radius: null,
      children: [line],
    }
    return {root: frame, byKey: {'0:1': frame, '0:2': line}}
  }

  const child: DomNode = {
    key: '1',
    fingerprint: null,
    tag: 'span',
    box: {x: 16, y: 16, w: 200, h: 40},
    text: 'Starter',
    textBoxes: null,
    rendered: 'Starter',
    marks: [],
    role: null,
    label: null,
    children: [],
  }

  const root: DomNode = {
    key: '0',
    fingerprint: null,
    tag: 'div',
    box: {x: 0, y: 0, w: 600, h: 72},
    text: null,
    textBoxes: null,
    rendered: child.text,
    marks: [],
    role: null,
    label: null,
    children: [child],
  }

  const page = {root, byKey: {'0': root, '1': child}}

  const INSTALLED: readonly string[] = ['Inter', 'Satoshi', 'Georgia']

  const ANSWERS_NOTHING: readonly string[] = ['-apple-system', 'blinkmacsystemfont']

  const supplies = (family: string): boolean =>
    defersToTheSystem(family) ? !ANSWERS_NOTHING.includes(family.toLowerCase()) : INSTALLED.includes(family)

  const drawnBy = (stack: string | undefined): Drawn => {
    if (stack === undefined)
      return {drew: 'unread', why: 'the page names no font-family here, so which face drew here was never read'}
    const asked = stack.split(',').map((family) => family.replaceAll(/["']/gu, '').trim())
    const absent = asked.filter((family) => !defersToTheSystem(family) && !supplies(family))
    for (const family of asked) {
      if (defersToTheSystem(family)) {
        if (supplies(family)) return {drew: 'deferred', to: family, absent}
        continue
      }
      if (!absent.includes(family)) return {drew: 'family', family, absent}
    }
    return {drew: 'default', absent}
  }

  const AS_A_BROWSER_COMPUTES_IT: Readonly<Record<string, string>> = {'font-style': 'normal'}

  const styled = (stated: Readonly<Record<string, string>>) => {
    const properties = {...AS_A_BROWSER_COMPUTES_IT, ...stated}
    const bare: CssomNode = {key: '0', fingerprint: null, declarations: [], properties: {}, container: null}
    const span: CssomNode = {
      key: '1',
      fingerprint: null,
      declarations: [],
      properties,
      container: null,
      face: drawnBy(stated['font-family']),
    }
    return {root: bare, byKey: {'0': bare, '1': span}}
  }

  const NO_STAMPS: readonly PageStamp[] = []

  const read = (input: Stated & {readonly properties: Readonly<Record<string, string>>}) => {
    const edges = [pairedTo('0:1', '0'), pairedTo('0:2', '1')]
    const mapping = mappedTo(edges)
    const design = designed(input)
    const cssom = styled(input.properties)
    const measured: Measured = {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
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
      stated: readStated({design, page: measured, mapping}).byPage['1'],
      hints: hints.filter((hint) => hint.kind === 'type'),
      deltas: deltas.filter((delta) => delta.hint.kind === 'type'),
    }
  }

  it('asks for the type step the project names, rather than the pixel size, where the page renders text at another size, and reports it as the difference it is', () => {
    const built = read({size: 14, properties: {'font-size': '24px'}})

    expect(built.hints).toMatchObject([
      {
        kind: 'type',
        target: {model: 'dom', key: '1'},
        design: {model: 'fom', key: '0:2'},
        token: {token: '--text-sm', as: 'var(--text-sm)'},
        measure: null,
        lines: null,
        trim: null,
      },
    ])
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: '24px', pair: {left: {key: '0:2'}}}])
  })

  const SYSTEM_STACK =
    '-apple-system, "system-ui", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji"'

  it('reports the typeface when the page names a different family, in the names both sides use and with no pixel', () => {
    const built = read({size: 14, properties: {'font-size': '0.875rem', 'font-family': 'Satoshi, sans-serif'}})

    expect(
      built.hints,
      'the design states Inter and the page names Satoshi, which is a departure a reader can act on without a machine to compare it on',
    ).toMatchObject([
      {
        kind: 'type',
        target: {model: 'dom', key: '1'},
        design: {model: 'fom', key: '0:2'},
        token: null,
        typeface: {states: {family: 'Inter', style: null}, asks: {renders: 'family', family: 'Satoshi'}},
        measure: null,
        lines: null,
        trim: null,
      },
    ])
    expect(
      JSON.stringify(built.hints).match(/\d+px/u),
      'and it carries no pixel, because no arm of this vocabulary does',
    ).toBeNull()
    expect(built.deltas).toMatchObject([{honoured: 'violated', observed: 'Satoshi', pair: {left: {key: '0:2'}}}])
  })

  it('separates the style Figma bakes into the family from the family itself, so a weight is never read as a different typeface', () => {
    const agreeing = read({
      size: 14,
      properties: {'font-size': '0.875rem', 'font-family': '"Inter", sans-serif'},
    })

    expect(
      agreeing.hints,
      'the design states Inter:Bold only because Figma writes the style into the name, and the page renders Inter, so the family agrees and nothing is reported',
    ).toEqual([])

    const departing = read({
      size: 14,
      properties: {'font-size': '0.875rem', 'font-family': 'Satoshi'},
      family: 'Inter:Bold',
    })

    expect(
      departing.hints,
      'and where the family really does depart, the style is kept beside it rather than thrown away or compared',
    ).toMatchObject([
      {typeface: {states: {family: 'Inter', style: 'Bold'}, asks: {renders: 'family', family: 'Satoshi'}}},
    ])
  })

  it('reports a page that defers to the system where the design named a face, without claiming which face the system gives it', () => {
    const built = read({size: 14, properties: {'font-size': '0.875rem', 'font-family': SYSTEM_STACK}})

    expect(
      built.hints,
      'the design asked for Inter and the page never asks for it: whether the system answers one face or another is the machine, but that the page does not ask is the page, and that is what is reported',
    ).toMatchObject([
      {
        kind: 'type',
        token: null,
        typeface: {states: {family: 'Inter', style: null}, asks: {renders: 'deferred', to: '-apple-system'}},
      },
    ])

    const [hint] = built.hints
    const asks = hint?.kind === 'type' ? hint.typeface?.asks : undefined
    expect(
      asks?.renders === 'deferred' ? asks.stack : null,
      'it carries every face the page asked for, in the order the page wrote them and without the quotes CSS needs, because the stack is the same on every machine where a resolved face is not',
    ).toBe(SYSTEM_STACK.replaceAll('"', ''))
    expect(
      JSON.stringify(built.hints),
      'and it never names a face as the one the page renders, because that is the thing it cannot know',
    ).not.toContain('"family":"-apple-system"')

    expect(built.deltas).toMatchObject([{honoured: 'violated', pair: {left: {key: '0:2'}}}])
    expect(
      built.deltas[0]?.observed,
      'what was observed is what the page asks for, said as a deferral and not as a rendered face',
    ).toContain(SYSTEM_STACK.replaceAll('"', ''))
  })

  it('says nothing where the page defers but names the face the design states somewhere in the stack, because then the page does ask for it', () => {
    const built = read({
      size: 14,
      properties: {'font-size': '0.875rem', 'font-family': '-apple-system, Inter, sans-serif'},
    })

    expect(
      built.hints,
      'the page writes a stack that names Inter, so the design\u2019s face is one the page asks for and nothing here is a departure the product can establish',
    ).toEqual([])
  })

  it('says nothing where the design states no face at all, because a page that defers departs from nothing', () => {
    const built = read({size: 14, properties: {'font-size': '0.875rem', 'font-family': SYSTEM_STACK}, family: ''})

    expect(
      built.hints,
      'a design that names no family asks for no face, so the page deferring to the system is not a departure from anything',
    ).toEqual([])
  })

  it('says nothing about a text the page renders at the size the design states', () => {
    const built = read({size: 14, properties: {'font-size': '14px'}})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('reads the weight the design states, including the one Figma bakes into the family name, and reports a departure only where both sides state one', () => {
    const PAGE: Readonly<Record<string, string>> = {
      'font-size': '0.875rem',
      'font-family': 'Inter',
      'font-weight': '400',
    }
    const baked = read({size: 14, family: 'Inter:Medium', weight: null, properties: PAGE})

    expect(
      baked.hints,
      'the design states its weight in the one word Figma bakes into the family name, and Medium is 500 where the page renders 400',
    ).toMatchObject([{kind: 'type', token: null, typeface: null, weight: '500'}])
    expect(baked.deltas).toMatchObject([{honoured: 'violated', observed: '400', pair: {left: {key: '0:2'}}}])

    expect(
      read({size: 14, family: 'Inter:Medium', weight: 700, properties: PAGE}).hints,
      'a weight the design states outright is the weight, and the baked style never overwrites it',
    ).toMatchObject([{weight: '700'}])

    expect(
      read({size: 14, family: 'Inter:Italic', weight: null, properties: PAGE}).hints,
      'a slant is no weight, so a family baked with one states no weight to compare, and the slant it does state is read as a slant: the page draws these glyphs upright where the design states italic',
    ).toMatchObject([{kind: 'type', typeface: null, weight: null, slant: 'italic'}])

    expect(
      read({
        size: 14,
        family: 'Inter:Medium',
        weight: null,
        properties: {'font-size': '0.875rem', 'font-family': 'Inter'},
      }).hints,
      'and a weight the page never renders leaves nothing to depart from, rather than a difference against nothing',
    ).toEqual([])
  })

  it('compares the leading and the tracking in one unit, and says nothing of a page value it cannot bring into that unit', () => {
    const base = designed({size: 14}).byKey['0:2'].text
    if (base === null) throw new Error('the label has no text')
    const start = {...base, content: 'Start'}
    const end = {...base, content: 'er'}
    const pageType = {size: 30, lineHeight: 36, properties: {'font-size': '30px', 'line-height': '36px'}}
    const shared = read({...pageType, runs: [start, end]})
    expect(shared.hints).toMatchObject([{token: {token: '--text-sm'}, leading: {token: '--leading-tight'}}])
    expect(shared.stated).toMatchObject({
      'font-size': {size: {design: 14, page: 30}},
      'line-height': {size: {design: 14, page: 36}},
    })
    const mixed = read({...pageType, runs: [start, {...end, typography: {...end.typography, size: 18}}]})
    expect(mixed.hints).toMatchObject([{token: null, leading: {token: '--leading-tight'}}])
    expect(mixed.stated).not.toHaveProperty('font-size')

    const departing = read({
      size: 14,
      lineHeight: 14,
      properties: {'font-size': '0.875rem', 'font-family': 'Inter', 'line-height': '24px'},
    })

    expect(
      departing.hints,
      'the leading departs where the size does not, so the hint names the step the project has for the leading alone, which is a leading token and never the font-size token that happens to state the same number',
    ).toMatchObject([
      {kind: 'type', token: null, leading: {token: '--leading-tight', as: 'var(--leading-tight)'}, tracking: null},
    ])
    expect(departing.deltas).toMatchObject([{honoured: 'violated', observed: '24px', pair: {left: {key: '0:2'}}}])

    expect(
      read({
        size: 16,
        lineHeight: 24,
        properties: {'font-size': '16px', 'font-family': 'Inter', 'line-height': '1.5'},
      }).hints,
      'a unitless leading is a multiple of the size the page renders, which is the 24 pixels the design states',
    ).toEqual([])

    expect(
      read({
        size: 16,
        letterSpacing: -0.32,
        properties: {'font-size': '16px', 'font-family': 'Inter', 'letter-spacing': '-0.02em'},
      }).hints,
      'and an em tracking is a multiple of that same size',
    ).toEqual([])

    expect(
      read({
        size: 14,
        lineHeight: 14,
        properties: {'font-size': '0.875rem', 'font-family': 'Inter', 'line-height': '0'},
      }).hints,
      'a bare zero is zero in every unit, so a reset leading is read and compared rather than passed over',
    ).toMatchObject([{leading: {token: '--leading-tight', as: 'var(--leading-tight)'}}])

    expect(
      read({
        size: 16,
        lineHeight: 24,
        properties: {'font-size': '16px', 'font-family': 'Inter', 'line-height': 'normal'},
      }).hints,
      'a normal leading is the face\u2019s own and no number, so there is no one unit to compare it in and nothing is reported',
    ).toEqual([])
  })

  it('says nothing where the page has no type to read, rather than reporting a difference against nothing', () => {
    const built = read({size: 14, properties: {}})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })
})
