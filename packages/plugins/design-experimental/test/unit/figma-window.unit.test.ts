import {describe, expect, it} from 'vitest'
import {readWindowDocument, type WindowFigma, type WindowNode} from '../../src/figma/window-document.js'

describe('a design read through the Figma plugin API', () => {
  const mixed = Symbol('mixed')
  const editor = (node: WindowNode | null): WindowFigma => ({mixed, getNodeById: () => node})
  const frame: WindowNode = {
    id: '1:2',
    name: 'Card',
    type: 'FRAME',
    visible: true,
    clipsContent: false,
    absoluteBoundingBox: {x: 10, y: 20, width: 300, height: 120},
    layoutMode: 'VERTICAL',
    itemSpacing: 8,
    paddingTop: 16,
    paddingLeft: 24,
    layoutSizingHorizontal: 'FILL',
    layoutSizingVertical: 'HUG',
    constraints: {horizontal: 'MIN', vertical: 'MIN'},
    opacity: 0.4,
    fills: [{type: 'SOLID', visible: true, opacity: 0.1, color: {r: 1, g: 0, b: 0}}],
    strokes: [{type: 'SOLID', visible: true, opacity: 1, color: {r: 0, g: 0, b: 1}}],
    strokeWeight: 2,
    strokeAlign: 'OUTSIDE',
    individualStrokeWeights: {top: 1, right: 2, bottom: 1, left: 2},
    effects: [
      {
        type: 'DROP_SHADOW',
        visible: true,
        radius: 2,
        spread: 0,
        color: {r: 0, g: 0, b: 0, a: 0.05},
        offset: {x: 0, y: 1},
      },
    ],
    componentProperties: {Style: {value: 'Outline', type: 'VARIANT'}},
    boundVariables: {fills: {id: 'VariableID:7'}},
    children: [
      {
        id: '1:3',
        name: 'Price',
        type: 'TEXT',
        characters: '$2500',
        fontName: {family: 'Inter', style: 'Bold'},
        fontSize: 48,
        lineHeight: {value: 56, unit: 'PIXELS'},
        letterSpacing: {value: -1, unit: 'PIXELS'},
        absoluteBoundingBox: {x: 10, y: 20, width: 140, height: 56},
        children: [],
      },
    ],
  }

  it('carries the facts a FOM needs, and says nothing where the editor says mixed', () => {
    const document = readWindowDocument(editor(frame), '1:2').nodes['1:2']?.document
    expect(document?.name).toBe('Card')
    expect(document?.absoluteBoundingBox).toEqual({x: 10, y: 20, width: 300, height: 120})
    expect(document?.layoutMode).toBe('VERTICAL')
    expect(document?.paddingTop).toBe(16)
    expect(document?.fills?.[0]?.color).toEqual({r: 1, g: 0, b: 0})
    expect(
      document?.fills?.[0]?.opacity,
      'a translucent fill states its own opacity, which is where a tint lives when the node itself is opaque',
    ).toBe(0.1)
    expect(document?.boundVariables?.fills).toEqual({id: 'VariableID:7'})

    expect(
      {
        opacity: document?.opacity,
        clipsContent: document?.clipsContent,
        strokeWeight: document?.strokeWeight,
        strokeAlign: document?.strokeAlign,
        individualStrokeWeights: document?.individualStrokeWeights,
        componentProperties: document?.componentProperties,
      },
      'the facts the FOM reader already reads off a node are all carried, because a door that drops them answers a design that states less than the node does',
    ).toEqual({
      opacity: 0.4,
      clipsContent: false,
      strokeWeight: 2,
      strokeAlign: 'OUTSIDE',
      individualStrokeWeights: {top: 1, right: 2, bottom: 1, left: 2},
      componentProperties: {Style: {value: 'Outline'}},
    })
    expect(document?.strokes?.[0]?.color).toEqual({r: 0, g: 0, b: 1})
    expect(document?.effects?.[0]).toEqual({
      type: 'DROP_SHADOW',
      visible: true,
      radius: 2,
      spread: 0,
      color: {r: 0, g: 0, b: 0, a: 0.05},
      offset: {x: 0, y: 1},
    })

    const text = document?.children?.[0]
    expect(text?.characters).toBe('$2500')
    expect(text?.style).toEqual({
      fontFamily: 'Inter',
      fontSize: 48,
      lineHeightPx: 56,
      lineHeightUnit: 'PIXELS',
      letterSpacing: -1,
    })

    const unsure = readWindowDocument(editor({...frame, characters: mixed, fills: mixed, strokeWeight: mixed}), '1:2')
    expect(unsure.nodes['1:2']?.document.characters).toBeUndefined()
    expect(unsure.nodes['1:2']?.document.fills).toBeUndefined()
    expect(
      unsure.nodes['1:2']?.document.strokeWeight,
      'a weight the editor calls mixed is absent, not a number the reader made up out of a symbol',
    ).toBeUndefined()
    expect(readWindowDocument(editor(null), '1:2').nodes['1:2']).toBeNull()
  })

  it('reads a node whose plugin API refuses a property that node type does not have, rather than being stopped by it', () => {
    const refusing = (held: Readonly<Record<string, unknown>>): WindowNode =>
      new Proxy(held, {
        has: (target, key) => key in target,
        get: (target, key) => {
          if (typeof key === 'string' && !(key in target))
            throw new TypeError(`node.${key}: no such property '${key}' on ${String(target.type)} node`)
          return Reflect.get(target, key)
        },
      })
    const component = refusing({
      id: '2:1',
      name: 'Device=Desktop, Mode=Light',
      type: 'COMPONENT',
      visible: true,
      absoluteBoundingBox: {x: 0, y: 0, width: 1440, height: 668},
      opacity: 1,
      constraints: {horizontal: 'MIN', vertical: 'MIN'},
      children: [refusing({id: '2:2', name: 'Label', type: 'TEXT', characters: 'Starter', children: []})],
    })

    const document = readWindowDocument(editor(component), '2:1').nodes['2:1']?.document

    expect(
      document?.name,
      'the Figma MCP sandbox throws on a property the node type does not carry instead of answering nothing, so every read is asked whether the node has it first',
    ).toBe('Device=Desktop, Mode=Light')
    expect(document?.opacity).toBe(1)
    expect(document?.constraints).toEqual({horizontal: 'MIN', vertical: 'MIN'})
    expect(
      {
        individualStrokeWeights: document?.individualStrokeWeights,
        clipsContent: document?.clipsContent,
        componentProperties: document?.componentProperties,
      },
      'a property this node type refuses is absent, which is what the node states, and not a failure of the whole read',
    ).toEqual({individualStrokeWeights: undefined, clipsContent: undefined, componentProperties: undefined})
    expect(document?.children?.[0]?.characters).toBe('Starter')
  })
})
