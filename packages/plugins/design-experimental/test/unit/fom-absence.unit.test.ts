import {describe, expect, it} from 'vitest'
import {readMcpFacts} from '../../src/figma/mcp-facts.js'
import {NO_DIALECT} from '../../src/pairing/tolerances.js'
import type {McpStyles} from '../../src/figma/mcp-context.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {readStatedRows, StatedRowSchema} from '../../src/tools/stated.js'
import {type BoundNames, pickFrame, readFomTree} from '../../src/figma/fom-reader.js'
import {FigmaNodesDocumentSchema, readVariableNames} from '../../src/figma/figma-schema.js'

describe('a reading the Figma answer carries states what it read and no more', () => {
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

  const grown = (node: Record<string, unknown>, bound: BoundNames | null = null) => {
    const frame = pickFrame(framed(node), '1:2')
    if (frame === null) throw new Error('the fixture holds no frame')
    return readFomTree(frame, undefined, bound)
  }

  const read = (node: Record<string, unknown>) => grown(node).root

  const stated = (node: Record<string, unknown>) => {
    const [row] = readStatedRows({tree: grown(node), spoken: {dialect: NO_DIALECT, resolver: ladderResolver}})
    return StatedRowSchema.parse(row)
  }

  it('states the words of a text node whose font size it could not read, with the size unread beside them', () => {
    const label = read({
      children: [
        {
          id: '1:3',
          name: 'Label',
          type: 'TEXT',
          characters: 'Buy now',
          style: {fontFamily: 'Inter', textCase: 'UPPER'},
          absoluteBoundingBox: {x: 0, y: 0, width: 80, height: 20},
        },
      ],
    }).children[0]

    expect(label?.text?.content).toBe('Buy now')
    expect(label?.text?.case).toBe('upper')
    expect(label?.text?.typography.size).toBeNull()
    expect(label?.text?.typography.family).toBe('Inter')

    const unnamed = read({
      children: [
        {
          id: '1:4',
          name: 'Caption',
          type: 'TEXT',
          characters: 'Per seat',
          style: {fontSize: 12},
          absoluteBoundingBox: {x: 0, y: 0, width: 80, height: 16},
        },
      ],
    }).children[0]

    expect(unnamed?.text?.content).toBe('Per seat')
    expect(unnamed?.text?.typography.size).toBe(12)
    expect(unnamed?.text?.typography.family).toBeNull()
  })

  it('states each run of a mixed headline and restores the default style after the last override', () => {
    const first = 'Building bold brands\nwith '
    const second = 'thoughtful design'
    const headline = {
      type: 'TEXT',
      characters: first + second,
      style: {fontFamily: 'Google Sans', fontStyle: 'Medium', fontWeight: 500, fontSize: 96, lineHeightPx: 96},
      characterStyleOverrides: [...Array.from(first, () => 0), ...Array.from(second, () => 7)],
      styleOverrideTable: {
        7: {
          fontFamily: 'Instrument Serif',
          fontStyle: 'Italic',
          fontPostScriptName: 'InstrumentSerif-Italic',
          fontWeight: 400,
          italic: true,
        },
      },
    }
    const base = {content: first, family: 'Google Sans', style: 'Medium', weight: 500, italic: null}
    const accent = {
      content: second,
      family: 'Instrument Serif',
      style: 'Italic',
      postScript: 'InstrumentSerif-Italic',
      weight: 400,
      italic: true,
      size: {px: 96},
      lineHeight: {px: 96},
    }
    expect(stated(headline).text).toMatchObject({content: first + second, runs: [base, accent]})
    expect(stated({...headline, characters: first + second + '!'}).text).toMatchObject({
      runs: [base, accent, {...base, content: '!'}],
    })
    expect(stated({...headline, characterStyleOverrides: []}).text).not.toHaveProperty('runs')
    expect(stated({...headline, styleOverrideTable: {}}).text).toMatchObject({
      size: null,
      lineHeight: null,
      mixed: [],
      runs: [base, {content: second, family: null, italic: null}],
    })

    const heading = {
      ...headline,
      style: {fontSize: 30, lineHeightPx: 36},
      characterStyleOverrides: [...Array.from(first, () => 1), ...Array.from(second, () => 7)],
    }
    const large = {fontSize: 48, lineHeightPx: 48}
    const metrics = {size: {px: 48}, lineHeight: {px: 48}}
    expect(stated({...heading, styleOverrideTable: {1: large, 7: large}}).text).toMatchObject({
      ...metrics,
      defaults: {size: {px: 30}, lineHeight: {px: 36}},
      mixed: [],
      runs: [metrics, metrics],
    })
    expect(stated({...heading, styleOverrideTable: {1: large, 7: {fontSize: 48}}}).text).toMatchObject({
      size: {px: 48},
      lineHeight: null,
      mixed: ['lineHeight'],
      runs: [metrics, {lineHeight: {px: 36}}],
    })

    const face = {fontFamily: 'Inter', fontStyle: 'Regular', fontWeight: 400}
    const overridden = {
      ...headline,
      characterStyleOverrides: [...Array.from(first, () => 1), ...Array.from(second, () => 7)],
      styleOverrideTable: {1: face, 7: {...face, fontStyle: 'Semi Bold', fontWeight: 600}},
    }
    expect(
      stated(overridden).text,
      'every character is overridden, so the face the node defaults to draws no glyph of it',
    ).toMatchObject({
      family: 'Inter',
      weight: null,
      mixed: ['style', 'weight'],
      defaults: {family: 'Google Sans', weight: 500},
    })
    expect(
      stated({...overridden, styleOverrideTable: {1: face, 7: face}}).text,
      'and where the runs agree, what they agree on is what the node states',
    ).toMatchObject({family: 'Inter', style: 'Regular', weight: 400, mixed: []})
  })

  it('states no gap for a frame that spaces its children between, where the spacing Figma reports is the room left over', () => {
    const row = (between: boolean) => ({
      layoutMode: 'HORIZONTAL',
      primaryAxisAlignItems: between ? 'SPACE_BETWEEN' : 'MIN',
      itemSpacing: 354,
      paddingLeft: 40,
      paddingRight: 60,
      children: [
        {id: '1:3', name: 'Left', type: 'FRAME', absoluteBoundingBox: {x: 40, y: 0, width: 722, height: 60}},
        {id: '1:4', name: 'Right', type: 'FRAME', absoluteBoundingBox: {x: 1116, y: 0, width: 24, height: 26}},
      ],
    })

    expect(
      read(row(true)).autoLayout,
      'space-between lays the children out on the room left over, so the spacing beside it states nothing the page must write',
    ).toMatchObject({justify: 'between', gap: null})
    expect(
      read(row(false)).autoLayout,
      'and a frame that does not space between states the spacing it was authored with',
    ).toMatchObject({justify: 'start', gap: 354})
  })

  it('states distinct gradient kinds for identical handles and leaves an unread stroke radius null', () => {
    const gradient = {
      gradientHandlePositions: [
        {x: 0, y: 0.5},
        {x: 1, y: 0.5},
        {x: 0, y: 1.5},
      ],
      gradientStops: [{position: 0.13294, color: {r: 56 / 255, g: 189 / 255, b: 248 / 255, a: 0.1}}],
    }
    const glow = {...gradient, type: 'GRADIENT_RADIAL'}
    const row = stated({
      fills: [glow, {...gradient, type: 'GRADIENT_LINEAR'}],
      strokes: [
        {
          ...glow,
          gradientHandlePositions: [
            {x: 0.25, y: 0.5},
            {x: 0.25, y: 1},
          ],
        },
      ],
      strokeWeight: 1,
    })
    const stops = [{at: 13, color: '#38bdf81a', alpha: 0.1, named: {names: 'unnamed'}}]
    expect(row.fills).toMatchObject([
      {layer: 'gradient', kind: 'radial', center: {x: 0, y: 0.5}, radiusX: {x: 1, y: 0}, radiusY: {x: 0, y: 1}, stops},
      {layer: 'gradient', kind: 'linear', angle: 0, stops},
    ])
    expect(row.fills[0]).not.toHaveProperty('angle')
    expect(row.stroke?.paints).toMatchObject([{kind: 'radial', radiusX: {x: 0, y: 0.5}, radiusY: null}])
  })

  const FAMILY = "font-[family-name:var(--font\\/font-name\\/font-name,'Google_Sans:Medium')]"

  const BOUND_TO_NOTHING = 'font-[family-name:var(--font\\/font-name\\/font-name)]'

  const SIZE = 'text-[length:14px]'

  const STATES_NO_PAINT: Pick<McpStyles, 'backgroundImage' | 'draws'> = {backgroundImage: null, draws: false}

  it('states the typeface the desktop design source names and says nothing where that design source names none, so an unnamed family is never an empty one', () => {
    const named = readMcpFacts({
      styles: {classes: [FAMILY, SIZE], text: 'Buy now', ...STATES_NO_PAINT},
      names: {},
      within: null,
    })
    const bound = readMcpFacts({
      styles: {classes: [BOUND_TO_NOTHING, SIZE], text: 'Buy now', ...STATES_NO_PAINT},
      names: {},
      within: null,
    })
    const silent = readMcpFacts({
      styles: {classes: [SIZE], text: 'Buy now', ...STATES_NO_PAINT},
      names: {},
      within: null,
    })

    expect(
      [named, bound, silent].map((typeface) => [typeface.fills, typeface.unexpressed]),
      'these three state a typeface and no paint at all: a node the answer writes no paint for states no fill, which is not the same answer as a node whose paint this reader could not read',
    ).toStrictEqual([
      [[], []],
      [[], []],
      [[], []],
    ])

    expect(
      named.text?.typography.family,
      'the design source states the family under the quoting and underscoring it writes',
    ).toBe('Google Sans:Medium')
    expect(
      bound.text?.typography.family,
      'a family bound to a variable the answer gives no fallback for is a family this design source could not read, not a family of no name',
    ).toBeNull()
    expect(silent.text?.typography.family, 'and so is a node the answer writes no family utility for').toBeNull()
    expect(silent.text?.content, 'the words survive a typeface the design source never names').toBe('Buy now')
    expect(silent.text?.typography.size, 'and so does every reading taken beside it').toBe(14)
  })

  const REST_DESIGN_SOURCE = 'the Figma REST API'

  const VARIABLES_CALL = '/v1/files/:key/variables/local'

  const INK = 'VariableID:112:2209'

  const LIBRARY_INK = 'VariableID:900:1'

  const bound = (names: Readonly<Record<string, string>>, refused: string | null = null): BoundNames => ({
    names,
    designSource: REST_DESIGN_SOURCE,
    call: VARIABLES_CALL,
    refused,
  })

  const PAINTED = {
    fills: [{type: 'SOLID', color: {r: 0, g: 0, b: 0, a: 1}}],
    boundVariables: {fills: {id: INK}},
  }

  it('names a bound variable from the table the design source read, and where no table spells it declares that rather than passing the variable id off as a name', () => {
    const served = readVariableNames({
      meta: {
        variables: {
          [INK]: {
            id: INK,
            name: 'foreground',
            key: '8d0d6b7f',
            variableCollectionId: 'VariableCollectionId:112:2208',
            resolvedType: 'COLOR',
            valuesByMode: {'112:0': {r: 0, g: 0, b: 0, a: 1}},
          },
        },
        variableCollections: {},
      },
    })

    expect(
      served,
      'the variables table is keyed by the same variable id a node binding states, so one lookup joins the two',
    ).toEqual({[INK]: 'foreground'})
    expect(
      readVariableNames({meta: {}}),
      'and an answer carrying no table at all is no table, never an empty one',
    ).toBeNull()

    const named = grown(PAINTED, bound(served ?? {}))

    expect(named.root.variables, 'a variable the table spells is read as the name the design gave it').toEqual({
      fills: 'foreground',
    })
    expect(named.root.fills[0], 'and the paint it binds carries that name as its token').toEqual({
      layer: 'solid',
      color: {r: 0, g: 0, b: 0, a: 1, token: 'foreground'},
    })
    expect(named.unread, 'so there is nothing for this read to declare unread').toBeUndefined()

    const subscribed = grown({...PAINTED, boundVariables: {fills: {id: LIBRARY_INK}}}, bound(served ?? {}))

    expect(
      subscribed.root.variables,
      'a variable the table does not spell names nothing, and its id is never served in a name own place',
    ).toEqual({})
    expect(subscribed.root.fills[0]).toEqual({layer: 'solid', color: {r: 0, g: 0, b: 0, a: 1, token: null}})
    expect(subscribed.unread, 'the design source says which nodes bind a variable it could not spell').toEqual([
      {
        facts: ['tokens'],
        how: 'unspoken',
        designSource: REST_DESIGN_SOURCE,
        call: VARIABLES_CALL,
        nodes: ['1:2'],
        reason: expect.stringContaining('spelled 0 of the 1 bindings this design states and left 1 on 1 nodes unnamed'),
      },
    ])

    const instead = {
      mcp: 'plugin:figma:figma',
      calls: ['get_metadata', 'get_design_context', 'get_variable_defs'],
      file: 'pricing',
      node: '1:2',
      pass: 'document',
      tools: ['design_get', "design_query from: 'stated'"],
    }
    const untabled = grown(PAINTED, {
      ...bound({}, 'Figma answered 403: Invalid scope(s): file_variables:read'),
      instead,
    })

    expect(untabled.root.variables).toEqual({})
    expect(
      untabled.unread,
      'and a design source that carried no table at all states that, with what the design source said',
    ).toEqual([
      {
        facts: ['tokens'],
        how: 'uncarried',
        designSource: REST_DESIGN_SOURCE,
        call: VARIABLES_CALL,
        reason: expect.stringContaining('file_variables:read'),
        instead,
      },
    ])
    expect(
      untabled.unread?.[0]?.reason,
      'a bound colour whose name is unread claims nothing about a token the project names',
    ).toContain('no rung of the naming ladder can match it')
    expect(untabled.unread?.[0]?.reason).toContain('denial is not a defect of the instrument')
    expect(untabled.unread?.[0]?.reason).toContain('instead.calls')
    expect(untabled.unread?.[0]?.reason).toContain('verbatim in document')
  })

  it('states no paint at all for a vector whose fillOverrideTable paints its regions apart, and names it unread', () => {
    const wordmark = (table: Record<string, unknown>) => ({
      children: [
        {
          id: '1:3',
          name: 'shadcnspace.',
          type: 'VECTOR',
          absoluteBoundingBox: {x: 0, y: 0, width: 119, height: 17},
          fills: [{type: 'SOLID', color: {r: 0.011_726, g: 0.027_338_8, b: 0.070_274, a: 1}}],
          fillOverrideTable: table,
        },
      ],
    })

    const apart = grown(
      wordmark({'2': null, '1': {fills: [{type: 'SOLID', color: {r: 1, g: 1, b: 1, a: 1}}]}}),
      bound({}),
    )

    expect(
      apart.root.children[0]?.fills,
      'the node states one colour and its regions another, so it states no one paint',
    ).toEqual([])
    expect(apart.unread).toEqual([
      {
        facts: ['fills'],
        how: 'unshaped',
        shape: 'a geometry node whose fillOverrideTable paints its regions apart',
        designSource: REST_DESIGN_SOURCE,
        call: VARIABLES_CALL,
        nodes: ['1:3'],
        reason: expect.stringContaining('fillOverrideTable'),
      },
    ])

    const together = grown(wordmark({'2': null}), bound({}))

    expect(
      together.root.children[0]?.fills,
      'a table naming no region of its own leaves the node painting its own colour',
    ).toEqual([{layer: 'solid', color: {r: 3, g: 7, b: 18, a: 1, token: null}}])
    expect(together.unread, 'so there is nothing for this read to declare unread').toBeUndefined()

    const green = [{type: 'SOLID', color: {r: 0.195_889, g: 0.818_55, b: 0.427_268, a: 1}}]
    const orange = [{type: 'SOLID', color: {r: 0.992_157, g: 0.435_294, b: 0.254_902, a: 1}}]
    const caption = (table: Record<string, unknown>) => ({
      children: [
        {
          id: '1:4',
          name: '2.1% vs last week',
          type: 'TEXT',
          absoluteBoundingBox: {x: 0, y: 0, width: 108, height: 13},
          characters: 'up down',
          style: {fontFamily: 'Poppins', fontSize: 13},
          fills: green,
          characterStyleOverrides: [1, 1, 7, 7, 7, 7, 7],
          styleOverrideTable: table,
        },
      ],
    })

    const runsApart = grown(caption({1: {fills: orange}, 7: {fills: green}}), bound({}))

    expect(
      runsApart.root.children[0]?.fills,
      'every character is painted by an entry of its own, so the node states no one paint either',
    ).toEqual([])
    expect(runsApart.unread).toEqual([
      {
        facts: ['fills'],
        how: 'unshaped',
        shape: 'a text node whose styleOverrideTable paints its runs apart',
        designSource: REST_DESIGN_SOURCE,
        call: VARIABLES_CALL,
        nodes: ['1:4'],
        reason: expect.stringContaining('styleOverrideTable'),
      },
    ])

    const runsUnpainted = grown(caption({1: {fontWeight: 600}, 7: {fontWeight: 400}}), bound({}))

    expect(
      runsUnpainted.root.children[0]?.fills,
      'an override table that paints nothing leaves every glyph the paint the node states',
    ).toEqual([{layer: 'solid', color: {r: 50, g: 209, b: 109, a: 1, token: null}}])
    expect(runsUnpainted.unread, 'so there is nothing for this read to declare unread').toBeUndefined()
  })

  it('carries the box a node is laid out in and the box its ink covers apart, at the fraction each states, and says nothing of an ink box where the node paints nothing', () => {
    const tree = grown({
      absoluteRenderBounds: {x: 0, y: -5, width: 600, height: 102},
      children: [
        {
          id: '1:3',
          name: 'Badge',
          type: 'INSTANCE',
          absoluteBoundingBox: {x: 686.5, y: 64, width: 67, height: 28},
          absoluteRenderBounds: {x: 686.5, y: 64, width: 67, height: 28},
        },
        {
          id: '1:4',
          name: 'Label',
          type: 'TEXT',
          characters: 'Buy now',
          absoluteBoundingBox: {x: 141, y: 30, width: 368, height: 96},
          absoluteRenderBounds: {x: 144.8486328125, y: 34.9599609375, width: 362.55419921875, height: 93.4080810546875},
        },
        {
          id: '1:5',
          name: 'Spacer',
          type: 'FRAME',
          absoluteBoundingBox: {x: 10, y: 10, width: 8, height: 8},
          absoluteRenderBounds: null,
        },
        {
          id: '1:6',
          name: 'Divider',
          type: 'RECTANGLE',
          absoluteBoundingBox: {x: 178.6665, y: 554, width: 10.6667, height: 7.3333},
        },
      ],
    })

    expect(
      tree.root.box,
      'a frame states the box it is laid out in and the reader carries it whole, origin and all',
    ).toEqual({x: 0, y: 0, w: 600, h: 72})
    expect(
      tree.root.ink,
      'and it carries the box its ink covers beside it, which a shadow pushes past the box it is laid out in',
    ).toEqual({x: 0, y: -5, w: 600, h: 102})

    expect(
      tree.byKey['1:3']?.box,
      'a half-pixel box is carried at the half pixel, because that fraction is what decides whether a crop of it lands on whole pixels',
    ).toEqual({x: 686.5, y: 64, w: 67, h: 28})
    expect(tree.byKey['1:3']?.ink, 'a node whose ink fills its box states the same box twice').toEqual({
      x: 686.5,
      y: 64,
      w: 67,
      h: 28,
    })

    expect(tree.byKey['1:4']?.box, 'a text node is laid out in the box the frame gives it').toEqual({
      x: 141,
      y: 30,
      w: 368,
      h: 96,
    })
    expect(
      tree.byKey['1:4']?.ink,
      'and its ink covers the glyph box inside that, which is the box Figma exports it at and is never the same box',
    ).toEqual({x: 144.8486328125, y: 34.9599609375, w: 362.55419921875, h: 93.4080810546875})

    expect(
      tree.byKey['1:5']?.ink,
      'a node the answer states as painting nothing has no ink box, and the box it is laid out in is never served in its place',
    ).toBeNull()
    expect(tree.byKey['1:5']?.box).toEqual({x: 10, y: 10, w: 8, h: 8})

    expect(
      tree.byKey['1:6']?.ink,
      'and a node the answer says nothing about states none either, rather than claiming its own bounding box is the box it exports at',
    ).toBeNull()
    expect(tree.byKey['1:6']?.box, 'a third of a pixel survives the read as a third of a pixel').toEqual({
      x: 178.6665,
      y: 554,
      w: 10.6667,
      h: 7.3333,
    })
  })

  it('states the one anchor it read where the other anchor is unreadable, and nothing at all where neither is', () => {
    expect(read({constraints: {horizontal: 'STRETCH'}}).constraints).toEqual({horizontal: 'stretch', vertical: null})
    expect(read({constraints: {vertical: 'CENTER'}}).constraints).toEqual({horizontal: null, vertical: 'center'})
    expect(read({constraints: {horizontal: 'SIDEWAYS'}}).constraints).toBeNull()
  })

  it('states the corner radius the node draws where the file holds a radius wider than half the box it is drawn in', () => {
    const drawn = grown({
      children: [
        {
          id: '1:7',
          name: 'Rectangle 1895',
          type: 'RECTANGLE',
          rectangleCornerRadii: [899.1, 899.1, 0, 0],
          absoluteBoundingBox: {x: 0, y: 0, width: 270, height: 335.70001220703125},
        },
        {
          id: '1:8',
          name: 'Rectangle 1896',
          type: 'RECTANGLE',
          cornerRadius: 12,
          absoluteBoundingBox: {x: 0, y: 0, width: 270, height: 335.70001220703125},
        },
      ],
    })

    expect(
      drawn.byKey['1:7']?.radius,
      'no renderer draws a corner wider than half the shorter side, so the read states the arc the file draws',
    ).toEqual({'top-left': 135, 'top-right': 135, 'bottom-right': 0, 'bottom-left': 0})

    expect(drawn.byKey['1:8']?.radius, 'a radius the box can draw is read as the file states it').toEqual({
      'top-left': 12,
      'top-right': 12,
      'bottom-right': 12,
      'bottom-left': 12,
    })
  })
})
