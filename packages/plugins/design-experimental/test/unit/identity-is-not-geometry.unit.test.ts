// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {pickFrame, readFomTree} from '../../src/figma/fom-reader.js'
import {readMcpDesign} from '../../src/figma/mcp-fom.js'
import type {McpShape} from '../../src/figma/mcp-metadata.js'
import type {Box} from '../../src/model/geometry.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {readDom} from '../../src/page/dom-reader.js'

describe('a node prints what it is, not where it sits or which door read it', () => {
  type Scroll = {readonly x: number; readonly y: number}

  type Said = {readonly tag: string; readonly text: string; readonly role: string; readonly label: string}

  const UNSCROLLED: Scroll = {x: 0, y: 0}

  const SCROLLED: Scroll = {x: 40, y: 120}

  const SAID: Said = {tag: 'p', text: 'Per seat', role: 'note', label: 'price'}

  const PLACED: Box = {x: 0, y: 0, w: 80, h: 20}

  const REFLOWED: Box = {x: 4, y: 2, w: 96, h: 24}

  const CARD: Box = {x: 0, y: 0, w: 600, h: 72}

  const REDRAWN: Box = {x: 12, y: 8, w: 640, h: 96}

  const readPageNode = (said: Said, scroll: Scroll): DomNode => {
    const root = document.createElement('section')
    const element = document.createElement(said.tag)
    element.textContent = said.text
    element.setAttribute('role', said.role)
    element.setAttribute('aria-label', said.label)
    root.replaceChildren(element)
    document.body.replaceChildren(root)
    window.scroll(scroll.x, scroll.y)
    const read = readDom({root}).root.children[0]
    root.remove()
    if (read === undefined) throw new Error('the fixture page holds no element under the root')
    return read
  }

  const readDesignTree = (node: Record<string, unknown>, bounds: Box): Tree<FomNode> => {
    const answer = FigmaNodesDocumentSchema.parse({
      nodes: {
        '1:2': {
          document: {
            id: '1:2',
            name: 'Card',
            type: 'FRAME',
            absoluteBoundingBox: {x: 0, y: 0, width: 600, height: 72},
            children: [
              {
                id: '1:3',
                name: 'Price',
                type: 'TEXT',
                characters: 'Per seat',
                style: {fontFamily: 'Inter', fontSize: 14},
                absoluteBoundingBox: {x: bounds.x, y: bounds.y, width: bounds.w, height: bounds.h},
                ...node,
              },
            ],
          },
        },
      },
    })
    const frame = pickFrame(answer, '1:2')
    if (frame === null) throw new Error('the fixture holds no frame')
    return readFomTree(frame)
  }

  const readDesignNode = (node: Record<string, unknown>, bounds: Box): FomNode => {
    const read = readDesignTree(node, bounds).root.children[0]
    if (read === undefined) throw new Error('the fixture frame holds no child')
    return read
  }

  const readDoorNode = (shape: Partial<McpShape>, box: Box, classes: readonly string[]): FomNode =>
    readMcpDesign(
      {id: '1:2', kind: 'frame', name: 'Card', box, children: [], ...shape},
      {'1:2': {classes, text: null}},
      {},
    ).tree.root

  it('prints the same for a reflowed element on both sides, and differently for changed content', () => {
    const still = readPageNode(SAID, UNSCROLLED)
    const moved = readPageNode(SAID, SCROLLED)

    expect(moved.box).not.toEqual(still.box)
    expect(moved.fingerprint).toBe(still.fingerprint)

    expect(readPageNode({...SAID, text: 'Per month'}, UNSCROLLED).fingerprint).not.toBe(still.fingerprint)
    expect(readPageNode({...SAID, tag: 'span'}, UNSCROLLED).fingerprint).not.toBe(still.fingerprint)
    expect(readPageNode({...SAID, role: 'status'}, UNSCROLLED).fingerprint).not.toBe(still.fingerprint)
    expect(readPageNode({...SAID, label: 'cost'}, UNSCROLLED).fingerprint).not.toBe(still.fingerprint)

    const placed = readDesignNode({}, PLACED)
    const reflowed = readDesignNode({}, REFLOWED)

    expect(reflowed.box).not.toEqual(placed.box)
    expect(reflowed.fingerprint).toBe(placed.fingerprint)

    expect(readDesignNode({name: 'Cost'}, PLACED).fingerprint).not.toBe(placed.fingerprint)
    expect(readDesignNode({type: 'RECTANGLE'}, PLACED).fingerprint).not.toBe(placed.fingerprint)
    expect(readDesignNode({fills: [{type: 'SOLID', color: {r: 1, g: 0, b: 0, a: 1}}]}, PLACED).fingerprint).not.toBe(
      placed.fingerprint,
    )
  })

  it('prints a node the desktop door read as the REST API prints that same unchanged node', () => {
    const atTheDoor = readDoorNode({}, CARD, [])
    const redrawn = readDoorNode({}, REDRAWN, [])

    expect(redrawn.box).not.toEqual(atTheDoor.box)
    expect(redrawn.fingerprint).toBe(atTheDoor.fingerprint)
    expect(atTheDoor.fingerprint).toBe(readDesignTree({}, PLACED).root.fingerprint)

    expect(readDoorNode({name: 'Cost'}, CARD, []).fingerprint).not.toBe(atTheDoor.fingerprint)
    expect(readDoorNode({kind: 'group'}, CARD, []).fingerprint).not.toBe(atTheDoor.fingerprint)
    expect(readDoorNode({}, CARD, ['overflow-hidden']).fingerprint).not.toBe(atTheDoor.fingerprint)
  })
})
