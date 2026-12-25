import {describe, expect, it} from 'vitest'
import {readWindowDocument, type WindowFigma, type WindowNode} from '../../src/figma/window-document.js'

describe('a design read from the Figma editor in a browser', () => {
  const mixed = Symbol('mixed')
  const editor = (node: WindowNode | null): WindowFigma => ({mixed, getNodeById: () => node})
  const frame: WindowNode = {
    id: '1:2',
    name: 'Card',
    type: 'FRAME',
    visible: true,
    absoluteBoundingBox: {x: 10, y: 20, width: 300, height: 120},
    layoutMode: 'VERTICAL',
    itemSpacing: 8,
    paddingTop: 16,
    paddingLeft: 24,
    constraints: {horizontal: 'MIN', vertical: 'MIN'},
    fills: [{type: 'SOLID', visible: true, opacity: 1, color: {r: 1, g: 0, b: 0}}],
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
    expect(document?.boundVariables?.fills).toEqual({id: 'VariableID:7'})

    const text = document?.children?.[0]
    expect(text?.characters).toBe('$2500')
    expect(text?.style).toEqual({
      fontFamily: 'Inter',
      fontSize: 48,
      lineHeightPx: 56,
      lineHeightUnit: 'PIXELS',
      letterSpacing: -1,
    })

    const unsure = readWindowDocument(editor({...frame, characters: mixed, fills: mixed}), '1:2')
    expect(unsure.nodes['1:2']?.document.characters).toBeUndefined()
    expect(unsure.nodes['1:2']?.document.fills).toBeUndefined()
    expect(readWindowDocument(editor(null), '1:2').nodes['1:2']).toBeNull()
  })
})
