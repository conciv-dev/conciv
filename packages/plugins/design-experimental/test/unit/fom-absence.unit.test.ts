import {describe, expect, it} from 'vitest'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {pickFrame, readFomTree} from '../../src/figma/fom-reader.js'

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

  const read = (node: Record<string, unknown>) => {
    const frame = pickFrame(framed(node), '1:2')
    if (frame === null) throw new Error('the fixture holds no frame')
    return readFomTree(frame).root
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
  })

  it('states the one anchor it read where the other anchor is unreadable, and nothing at all where neither is', () => {
    expect(read({constraints: {horizontal: 'STRETCH'}}).constraints).toEqual({horizontal: 'stretch', vertical: null})
    expect(read({constraints: {vertical: 'CENTER'}}).constraints).toEqual({horizontal: null, vertical: 'center'})
    expect(read({constraints: {horizontal: 'SIDEWAYS'}}).constraints).toBeNull()
  })
})
