import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {Color} from '../../src/model/paint.js'
import {mappedTo, pairedTo} from '../utils/paired.js'
import {EffectSchema} from '../../src/hints/effect.js'
import {StrokeSchema} from '../../src/hints/stroke.js'
import type {Region} from '../../src/tools/schemas.js'
import type {Dialect} from '../../src/model/dialect.js'
import {readScored} from '../../src/tools/standings.js'
import {readHints} from '../../src/hints/hint-reader.js'
import {readDeltas} from '../../src/check/read-deltas.js'
import {readViolations} from '../../src/tools/departures.js'
import {CheckScorer} from '../../src/services/check-scorer.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {checkScorerLayer, readSuspect} from '../../src/check/check-scorer.js'
import {pickFrame, readFilledTree, readFomTree} from '../../src/figma/fom-reader.js'
import type {CssomNode, DomNode, FomEffect, FomNode, FomShadow, FomStroke, Measured} from '../../src/model/nodes.js'

describe('the stroke hint', () => {
  it('takes its weight as a token, with a weight per drawing side', () => {
    const weight = {token: 'border.width.thin', as: 'border'}
    const hint = {
      kind: 'stroke',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      align: 'inside',
      weight,
      color: {token: 'border.subtle', as: 'border-subtle'},
      sides: [{side: 'top', weight}],
    }
    expect(StrokeSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a weight in pixels, bare or in a bracket', () => {
    const hint = {
      kind: 'stroke',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      align: 'inside',
      weight: 1,
      color: {token: 'border.subtle', as: 'border-subtle'},
      sides: [],
    }
    expect(StrokeSchema.safeParse(hint).success).toBe(false)
    const authored = {token: 'border.width.thin', as: 'border-[1px]'}
    expect(StrokeSchema.safeParse({...hint, weight: authored}).success).toBe(false)
  })

  it('refuses a key it does not know', () => {
    const hint = {
      kind: 'stroke',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      align: 'inside',
      weight: {token: 'border.width.thin', as: 'border'},
      color: {token: 'border.subtle', as: 'border-subtle'},
      sides: [],
      offset: '-1px',
    }
    expect(StrokeSchema.safeParse(hint).success).toBe(false)
  })

  it('refuses a side at zero, because a side that does not draw is absent', () => {
    const hint = {
      kind: 'stroke',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      align: 'outside',
      weight: {token: 'border.width.thin', as: 'border'},
      color: {token: 'border.subtle', as: 'border-subtle'},
      sides: [{side: 'end', weight: {token: 'border.width.none', as: '0'}}],
    }
    expect(StrokeSchema.safeParse(hint).success).toBe(false)
  })
})

describe('the effect hint', () => {
  it('keeps its layers in paint order', () => {
    const hint = {
      kind: 'effect',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      layers: [
        {layer: 'background-blur', radius: {token: 'blur.md', as: 'backdrop-blur-md'}},
        {
          layer: 'drop-shadow',
          x: {token: 'space.0', as: 'x-0'},
          y: {token: 'space.1', as: 'y-1'},
          blur: {token: 'blur.sm', as: 'blur-sm'},
          spread: {token: 'space.0', as: 'spread-0'},
          color: {token: 'shadow.ambient', as: 'shadow-ambient'},
        },
      ],
    }
    const parsed = EffectSchema.safeParse(hint)
    expect(parsed.success).toBe(true)
    expect(parsed.data?.layers.map((layer) => layer.layer)).toEqual(['background-blur', 'drop-shadow'])
  })

  it('refuses a layer carrying a hex colour', () => {
    const hint = {
      kind: 'effect',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      layers: [
        {
          layer: 'inner-shadow',
          x: {token: 'space.0', as: 'x-0'},
          y: {token: 'space.1', as: 'y-1'},
          blur: {token: 'blur.sm', as: 'blur-sm'},
          spread: {token: 'space.0', as: 'spread-0'},
          color: '#0b0b0b',
        },
      ],
    }
    expect(EffectSchema.safeParse(hint).success).toBe(false)
  })
})

describe('a border and a shadow the design states are read against the page', () => {
  const REGION: Region = {model: 'fom', key: '0:1'}

  const DIALECT: Dialect = {
    tokens: [
      {
        name: '--border-subtle',
        value: '#3366cc',
        scheme: 'any',
        condition: '',
        roles: ['color'],
        source: 'tokens.css',
        from: 'parsed',
      },
    ],
    utilities: [
      {
        className: 'border',
        property: 'border-width',
        value: '1px',
        condition: '',
        roles: ['spacing'],
        px: 1,
        source: 'utilities.css',
      },
    ],
    scale: null,
    authored: (token) => `var(${token})`,
    containerQueries: false,
  }

  const BLUE: Color = {r: 51, g: 102, b: 204, a: 1, token: null}

  const EDGE: FomStroke = {align: 'inside', weight: 1, sides: null, paints: [{layer: 'solid', color: BLUE}]}

  const SHADOW: FomShadow = {layer: 'drop-shadow', x: 0, y: 2, blur: 8, spread: 0, color: BLUE}

  const BLUE_A_NOTATION_OFF = 'rgb(66, 110, 194)'

  const BOUND_BLUE: Color = {...BLUE, token: '--border-subtle'}

  const BOUND_EDGE: FomStroke = {...EDGE, paints: [{layer: 'solid', color: BOUND_BLUE}]}

  const BOUND_SHADOW: FomShadow = {...SHADOW, color: BOUND_BLUE}

  const CAST_A_NOTATION_OFF = `${BLUE_A_NOTATION_OFF} 0px 2px 8px 0px`

  const designed = (input: {readonly stroke: FomStroke | null; readonly effects: readonly FomEffect[]}) => {
    const card: FomNode = {
      key: 'card',
      fingerprint: null,
      name: 'Card',
      kind: 'frame',
      box: {x: 0, y: 0, w: 600, h: 72},
      text: null,
      fills: [],
      stroke: input.stroke,
      effects: input.effects,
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
    return {root: card, byKey: {'0:1': card}}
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

  const drawnAs = (tag: string) => {
    const node: DomNode = {...root, tag}
    return {root: node, byKey: {'0': node}}
  }

  const vectored = (width: string, colour: string): Readonly<Record<string, string>> => ({
    'stroke-width': width,
    stroke: colour,
    'border-top-width': '0px',
    'border-right-width': '0px',
    'border-bottom-width': '0px',
    'border-left-width': '0px',
  })

  const bordered = (width: string, colour: string): Readonly<Record<string, string>> => ({
    'border-top-width': width,
    'border-right-width': width,
    'border-bottom-width': width,
    'border-left-width': width,
    'border-top-color': colour,
    'border-right-color': colour,
    'border-bottom-color': colour,
    'border-left-color': colour,
  })

  const read = (input: {
    readonly stroke?: FomStroke | null
    readonly effects?: readonly FomEffect[]
    readonly properties: Readonly<Record<string, string>>
    readonly declarations?: CssomNode['declarations']
    readonly dialect?: Dialect
    readonly tag?: string
  }) => {
    const drawn = input.tag === undefined ? page : drawnAs(input.tag)
    const edges = [pairedTo('0:1', '0')]
    const mapping = mappedTo(edges)
    const design = designed({stroke: input.stroke ?? null, effects: input.effects ?? []})
    const style: CssomNode = {
      key: '0',
      fingerprint: null,
      declarations: input.declarations ?? [],
      properties: input.properties,
      container: null,
    }
    const cssom = {root: style, byKey: {'0': style}}
    const measured: Measured = {
      width: 1280,
      interval: {from: 1280, to: 1280, fromEdge: 'range', toEdge: 'range'},
      taken: 'live',
      dom: drawn,
      cssom,
      stamps: [],
    }
    const {hints} = readHints({
      design,
      page: drawn,
      cssom,
      mapping,
      dialect: input.dialect ?? DIALECT,
      resolver: ladderResolver,
      unit: null,
      region: REGION,
    })
    const deltas = readDeltas({design, hints, mapping, page: measured, region: REGION})
    return {hints, deltas, mapping}
  }

  it('asks for the stroke the design states where the page draws a wider border, naming the width utility and the colour token', () => {
    const built = read({stroke: EDGE, properties: bordered('4px', 'rgb(51, 102, 204)')})

    expect(built.hints).toMatchObject([
      {
        kind: 'stroke',
        target: {model: 'dom', key: '0'},
        design: {model: 'fom', key: '0:1'},
        align: 'inside',
        weight: {utility: 'border'},
        color: {token: '--border-subtle', as: 'var(--border-subtle)'},
        sides: [],
      },
    ])
    expect(built.deltas.map((delta) => delta.hint.kind)).toEqual(['stroke'])
  })

  it('compares named and unnamed strokes with the colours the page draws on the border', () => {
    const built = read({stroke: EDGE, properties: bordered('1px', 'rgb(220, 38, 38)')})

    expect(built.hints).toMatchObject([{kind: 'stroke', design: {key: '0:1'}}])

    const renders = 'oklch(0.922 0 0)'
    const dialect: Dialect = {
      ...DIALECT,
      utilities: [],
      tokens: [
        ...DIALECT.tokens,
        {
          name: '--border',
          value: renders,
          scheme: 'any',
          condition: '',
          roles: ['color'],
          source: 'tokens.css',
          from: 'parsed',
        },
      ],
    }
    const stroke: FomStroke = {
      ...EDGE,
      align: 'center',
      paints: [{layer: 'solid', color: {r: 229, g: 231, b: 235, a: 1, token: null}}],
    }
    const rule = read({
      stroke,
      dialect,
      properties: {
        'border-top-width': '1px',
        'border-right-width': '0px',
        'border-bottom-width': '0px',
        'border-left-width': '0px',
        'border-color': renders,
        'border-left-color': 'rgb(51, 102, 204)',
      },
    })
    const steps = {reads: 'colour', states: '#e5e7eb', nearest: {token: '--border', deltaE: expect.any(Number)}}
    expect(rule.deltas).toMatchObject([
      {
        honoured: 'honoured',
        observed: renders,
        hint: {
          kind: 'escape',
          property: 'border-color',
          departure: null,
          refused: {...steps, agreement: 'agrees', renders, tolerance: 2.3},
        },
      },
    ])

    const same = read({stroke, dialect, properties: bordered('1px', renders)})
    expect(same.deltas).toMatchObject([{honoured: 'honoured', observed: renders}])
    expect(readViolations(same.deltas)).toEqual({hints: [], unexpressible: []})

    const inset = read({
      stroke: {...stroke, align: 'inside'},
      dialect,
      properties: {...bordered('0px', BLUE_A_NOTATION_OFF), 'box-shadow': `${renders} 0px 0px 0px 1px inset`},
      declarations: [
        {property: 'border-color', value: 'var(--edge)', authored: 'var(--edge)', specificity: [0, 1, 0], order: 1},
      ],
    })
    expect(inset.deltas).toMatchObject([
      {honoured: 'honoured', observed: renders, hint: {property: 'border-color', read: null}},
    ])

    const other = 'rgb(51, 102, 204)'
    const changed = read({stroke, dialect, properties: {...bordered('1px', renders), 'border-bottom-color': other}})
    expect(changed.deltas).toMatchObject([
      {
        honoured: 'violated',
        observed: other,
        hint: {
          kind: 'escape',
          property: 'border-color',
          departure: {renders: other, suspect: 'design'},
          refused: {...steps, agreement: 'differs', renders: other},
        },
      },
    ])
  })

  it('distinguishes an unread border, a ring, an inward outline or a one-sided rule with zero border width, and a matching border', () => {
    const stroke: FomStroke = {...EDGE, align: 'outside', weight: 2}
    const built = read({stroke, properties: {}})

    expect(readViolations(built.deltas)).toEqual({hints: [], unexpressible: []})
    expect(built.hints).toMatchObject([
      {
        kind: 'escape',
        property: 'border-width',
        states: {authored: 'nothing-nameable'},
        refused: {reads: 'unread', properties: ['border-width', 'border-color']},
      },
    ])

    const colour = 'rgb(51, 102, 204)'
    const ring = `${colour} 0px 0px 0px 2px`
    const properties = {...bordered('0px', colour), 'border-width': '0px'}
    const declarations: CssomNode['declarations'] = [
      {property: 'border-width', value: '0px', authored: '0px', specificity: [0, 0, 0], order: 0},
    ]
    const ringed = read({stroke, declarations, properties: {...properties, 'box-shadow': ring}})
    expect(ringed.deltas).toEqual(read({stroke, declarations, properties}).deltas)
    expect(ringed.deltas).toMatchObject([{honoured: 'violated', observed: '0px'}])
    const answer = readViolations(ringed.deltas)
    const refused = {reads: 'length', px: 2, roles: ['border'], named: [], nearest: null, step: null, base: null}
    const at = {design: REGION, target: {model: 'dom', key: '0'}}
    expect(answer.hints).toEqual([
      {
        ...at,
        kind: 'escape',
        property: 'border-width',
        states: {authored: 'nothing-nameable'},
        built: {authored: 'nothing-nameable'},
        read: null,
        departure: null,
        refused,
      },
    ])
    expect(answer.hints.map(readSuspect)).toEqual(['undecided'])
    expect(
      answer.unexpressible,
      'and the row that reports it carries the refusal and the length the design states, so what the sentence used to repeat is read off the values',
    ).toEqual([{...at, kind: 'escape', refused, statedPx: 2, reason: expect.any(String)}])
    const scorer = Effect.runSync(Effect.provide(CheckScorer, checkScorerLayer))
    expect(scorer.verdict(readScored({...ringed, complete: true, readings: 1}))).toBe('broken')

    const named = read({
      stroke,
      properties,
      declarations: [
        {property: 'border-width', value: 'var(--edge)', authored: 'var(--edge)', specificity: [0, 1, 0], order: 1},
      ],
    })
    expect(readViolations(named.deltas)).toMatchObject({
      hints: [{kind: 'escape', built: {authored: 'token', token: '--edge'}, departure: null}],
      unexpressible: [],
    })

    const shadow = {...SHADOW, y: 0, blur: 0, spread: 2}
    expect(read({effects: [shadow], properties: {'box-shadow': ring}}).hints).toEqual([])
    expect(read({effects: [SHADOW], properties: {'box-shadow': ring}}).hints).toMatchObject([{property: 'box-shadow'}])
    expect(read({stroke, properties: bordered('2px', colour)}).hints).toEqual([])

    const inside: FomStroke = {...stroke, align: 'inside'}
    const inset = `${ring} inset`
    const cast = `${colour} 0px 2px 8px 0px`
    const layered = `rgba(0, 0, 0, 0) 0px 0px 0px 0px, ${inset}, ${cast}`
    const painted = (value: string) => ({...properties, 'box-shadow': value})
    expect(read({stroke: inside, effects: [SHADOW], properties: painted(layered)}).hints).toEqual([])

    const outlined = (width: string, offset: string) => ({
      ...properties,
      'outline-style': 'solid',
      'outline-width': width,
      'outline-offset': offset,
      'outline-color': colour,
    })
    expect(read({stroke: inside, properties: outlined('2px', '-2px')}).hints).toEqual([])
    expect(read({stroke: inside, declarations, properties: outlined('2px', '0px')}).deltas).toMatchObject([
      {honoured: 'violated', observed: '0px'},
    ])

    expect(read({stroke: inside, declarations, properties: painted(ring)}).deltas).toMatchObject([
      {honoured: 'violated'},
    ])
    const wrong = 'rgb(220, 38, 38)'
    const thin = `${colour} 0px 0px 0px 1px inset`
    const ringedCard = (layer: string) => read({stroke: EDGE, properties: painted(layer)}).deltas
    expect(ringedCard(thin.replace(colour, wrong))).toMatchObject([{honoured: 'violated', observed: wrong}])
    expect(ringedCard(thin.replace('0px', '1px'))).toMatchObject([{honoured: 'violated', observed: '0px'}])
    expect(ringedCard('rgba(0, 0, 0, 0) 0px 0px 0px 1px inset')).toMatchObject([{honoured: 'violated'}])
    expect(read({stroke: EDGE, properties: {...bordered('2px', colour), 'box-shadow': thin}}).deltas).toMatchObject([
      {honoured: 'violated', observed: '2px'},
    ])
    expect(ringedCard(inset)).toMatchObject([{honoured: 'violated', observed: '2px'}])

    const ruled: FomStroke = {...EDGE, sides: {top: 1, right: 0, bottom: 0, left: 0}}
    const rule = `${colour} 0px 1px 0px 0px inset`
    const asksFor = (value: string) => read({stroke: ruled, properties: painted(value)}).hints
    expect(asksFor(rule)).toEqual([])
    expect(read({stroke: ruled, effects: [SHADOW], properties: painted(`${rule}, ${cast}`)}).hints).toEqual([])
    const departs = [{kind: 'stroke', align: 'inside', weight: {utility: 'border'}, sides: []}]
    expect(asksFor(`${colour} 0px -1px 0px 0px inset`)).toMatchObject(departs)
    expect(asksFor(`${colour} 0px 1px 2px 0px inset`), 'a blur makes it a shadow, not a rule').toMatchObject(departs)
    expect(asksFor(`${colour} 0px 1px 0px 2px inset`), 'and so does a spread').toMatchObject(departs)
    expect(asksFor(`${colour} 1px 1px 0px 0px inset`), 'and so does a second offset').toMatchObject(departs)
  })

  it('lets a border and a shadow one notation of one token off pass where the design binds a variable, and reports both where it binds nothing', () => {
    const edge = read({stroke: EDGE, properties: bordered('1px', BLUE_A_NOTATION_OFF)})

    expect(edge.hints).toMatchObject([{kind: 'stroke', design: {key: '0:1'}}])

    const boundEdge = read({stroke: BOUND_EDGE, properties: bordered('1px', BLUE_A_NOTATION_OFF)})

    expect(boundEdge.hints).toEqual([])
    expect(boundEdge.deltas).toEqual([])

    const cast = read({effects: [SHADOW], properties: {'box-shadow': CAST_A_NOTATION_OFF}})

    expect(cast.hints).toMatchObject([{kind: 'escape', property: 'box-shadow', design: {key: '0:1'}}])

    const boundCast = read({effects: [BOUND_SHADOW], properties: {'box-shadow': CAST_A_NOTATION_OFF}})

    expect(boundCast.hints).toEqual([])
    expect(boundCast.deltas).toEqual([])
  })

  it('says nothing where the page draws the border the design states, in the width and the colour it states', () => {
    const built = read({stroke: EDGE, properties: bordered('1px', 'rgb(51, 102, 204)')})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('says nothing where an icon draws the stroke the design states as a vector, not as a border', () => {
    const built = read({stroke: EDGE, properties: vectored('1px', 'rgb(51, 102, 204)'), tag: 'path'})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('reports the stroke where an icon paints none, rather than reading the width it would draw at', () => {
    const built = read({stroke: EDGE, properties: vectored('1px', 'none'), tag: 'path'})

    expect(built.hints).toMatchObject([{kind: 'stroke', design: {key: '0:1'}}])
    expect(built.deltas.map((delta) => delta.honoured)).toEqual(['violated'])
  })

  it('states the shadow in pixels where the project names no token a shadow can be written with', () => {
    const built = read({effects: [SHADOW], properties: {'box-shadow': 'none'}})

    expect(built.hints).toMatchObject([
      {kind: 'escape', property: 'box-shadow', states: {authored: 'nothing-nameable'}, design: {key: '0:1'}},
    ])
  })

  it('says the effect was unread where the page was never read for a shadow', () => {
    const built = read({effects: [SHADOW], properties: {}})

    expect(built.hints).toMatchObject([
      {
        kind: 'escape',
        property: 'box-shadow',
        refused: {reads: 'unread', properties: ['box-shadow']},
      },
    ])
  })

  it('says nothing where the page casts the shadow the design states', () => {
    const built = read({effects: [SHADOW], properties: {'box-shadow': 'rgb(51, 102, 204) 0px 2px 8px 0px'}})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })

  it('says nothing where a shadow Figma states as a filter and a shadow Tailwind layers behind four transparent ones are the same shadow', () => {
    const TENTH_OF_BLACK: Color = {r: 0, g: 0, b: 0, a: 0.1, token: null}
    const FILTERED: FomShadow = {layer: 'drop-shadow', x: 0, y: 10, blur: 15, spread: null, color: TENTH_OF_BLACK}
    const LAYERED = [
      'rgba(0, 0, 0, 0) 0px 0px 0px 0px',
      'rgba(0, 0, 0, 0) 0px 0px 0px 0px',
      'rgba(0, 0, 0, 0) 0px 0px 0px 0px',
      'rgba(0, 0, 0, 0) 0px 0px 0px 0px',
      'rgba(0, 0, 0, 0.1) 0px 10px 15px -3px',
      'rgba(0, 0, 0, 0.1) 0px 4px 6px -4px',
    ].join(', ')

    const built = read({effects: [FILTERED], properties: {'box-shadow': LAYERED}})

    expect(built.hints).toEqual([])
    expect(built.deltas).toEqual([])
  })
})

describe('a stroke and an effect the design carries are read from the Figma answer', () => {
  const framed = (node: Record<string, unknown>) =>
    FigmaNodesDocumentSchema.parse({
      nodes: {
        '1:2': {
          document: {
            id: '1:2',
            name: 'Card',
            type: 'FRAME',
            absoluteBoundingBox: {x: 0, y: 0, width: 600, height: 72},
            ...node,
          },
        },
      },
    })

  const read = (node: Record<string, unknown>) => {
    const frame = pickFrame(framed(node), '1:2')
    if (frame === null) throw new Error('the fixture holds no frame')
    return readFomTree(frame).root
  }

  it('reads a stroke with its weight, alignment, per-side weights and colour, the variables its paints are bound to, and the effects and opacity beside it', () => {
    const built = read({
      fills: [{type: 'SOLID', color: {r: 0.231, g: 0.51, b: 0.965, a: 1}}],
      strokes: [{type: 'SOLID', color: {r: 0.2, g: 0.4, b: 0.8, a: 1}}],
      strokeWeight: 1,
      strokeAlign: 'OUTSIDE',
      individualStrokeWeights: {top: 1, right: 1, bottom: 2, left: 1},
      effects: [{type: 'DROP_SHADOW', color: {r: 0, g: 0, b: 0, a: 0.2}, offset: {x: 0, y: 2}, radius: 8, spread: 0}],
      opacity: 0.5,
      boundVariables: {
        fills: [{id: 'VariableID:1:2', name: 'color/blue/500'}],
        strokes: {id: 'VariableID:3:4', name: 'color/slate/200'},
      },
    })

    expect(built.variables).toEqual({fills: 'color/blue/500', strokes: 'color/slate/200'})
    expect(built.fills).toEqual([{layer: 'solid', color: {r: 59, g: 130, b: 246, a: 1, token: 'color/blue/500'}}])
    expect(built.stroke).toEqual({
      align: 'outside',
      weight: 1,
      sides: {top: 1, right: 1, bottom: 2, left: 1},
      paints: [{layer: 'solid', color: {r: 51, g: 102, b: 204, a: 1, token: 'color/slate/200'}}],
    })
    expect(built.effects).toEqual([
      {layer: 'drop-shadow', x: 0, y: 2, blur: 8, spread: 0, color: {r: 0, g: 0, b: 0, a: 0.2, token: null}},
    ])
    expect(built.opacity).toBe(0.5)
  })

  it('reads no stroke where the node paints none, whatever weight it carries, and no effect it draws invisibly', () => {
    const built = read({
      strokes: [],
      strokeWeight: 4,
      effects: [{type: 'LAYER_BLUR', radius: 4, visible: false}],
    })

    expect(built.stroke).toBeNull()
    expect(built.effects).toEqual([])
  })

  it('completes a stroke from the stored design where the answer it read could not be read for paints', () => {
    const live = read({})
    const stored = read({
      strokes: [{type: 'SOLID', color: {r: 0, g: 0, b: 0, a: 1}}],
      strokeWeight: 1,
      effects: [{type: 'LAYER_BLUR', radius: 4}],
    })
    const filled = readFilledTree({
      live: {root: live, byKey: {'1:2': live}},
      stored: {root: stored, byKey: {'1:2': stored}},
      facts: ['fills'],
    })

    expect(filled.root.stroke).toEqual(stored.stroke)
    expect(filled.root.effects).toEqual(stored.effects)
  })
})
