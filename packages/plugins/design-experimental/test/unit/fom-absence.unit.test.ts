import {describe, expect, it} from 'vitest'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {pickFrame, readFomTree} from '../../src/figma/fom-reader.js'
import {readMcpFacts} from '../../src/figma/mcp-facts.js'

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

  const FAMILY = "font-[family-name:var(--font\\/font-name\\/font-name,'Google_Sans:Medium')]"

  const BOUND_TO_NOTHING = 'font-[family-name:var(--font\\/font-name\\/font-name)]'

  const SIZE = 'text-[length:14px]'

  it('states the typeface the desktop door names and says nothing where that door names none, so an unnamed family is never an empty one', () => {
    const named = readMcpFacts({styles: {classes: [FAMILY, SIZE], text: 'Buy now'}, names: {}, within: null})
    const bound = readMcpFacts({
      styles: {classes: [BOUND_TO_NOTHING, SIZE], text: 'Buy now'},
      names: {},
      within: null,
    })
    const silent = readMcpFacts({styles: {classes: [SIZE], text: 'Buy now'}, names: {}, within: null})

    expect(
      named.text?.typography.family,
      'the door states the family under the quoting and underscoring it writes',
    ).toBe('Google Sans:Medium')
    expect(
      bound.text?.typography.family,
      'a family bound to a variable the answer gives no fallback for is a family this door could not read, not a family of no name',
    ).toBeNull()
    expect(silent.text?.typography.family, 'and so is a node the answer writes no family utility for').toBeNull()
    expect(silent.text?.content, 'the words survive a typeface the door never names').toBe('Buy now')
    expect(silent.text?.typography.size, 'and so does every reading taken beside it').toBe(14)
  })

  it('states the one anchor it read where the other anchor is unreadable, and nothing at all where neither is', () => {
    expect(read({constraints: {horizontal: 'STRETCH'}}).constraints).toEqual({horizontal: 'stretch', vertical: null})
    expect(read({constraints: {vertical: 'CENTER'}}).constraints).toEqual({horizontal: null, vertical: 'center'})
    expect(read({constraints: {horizontal: 'SIDEWAYS'}}).constraints).toBeNull()
  })
})
