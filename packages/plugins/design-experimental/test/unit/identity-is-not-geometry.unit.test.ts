// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import type {Tree} from '../../src/model/tree.js'
import type {Box} from '../../src/model/geometry.js'
import {readDom} from '../../src/page/dom-reader.js'
import {readMcpDesign} from '../../src/figma/mcp-fom.js'
import type {McpStyles} from '../../src/figma/mcp-context.js'
import type {McpShape} from '../../src/figma/mcp-metadata.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import {countRungs, namedByTheDesign} from '../../src/model/naming.js'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {FIGMA_DESKTOP_DESIGN_SOURCE} from '../../src/figma/mcp-server.js'
import {pickFrame, pickStyleNames, readFomTree} from '../../src/figma/fom-reader.js'

describe('a node prints what it is, not where it sits or which design source read it', () => {
  type Scroll = {readonly x: number; readonly y: number}

  type Said = {readonly tag: string; readonly text: string; readonly role: string; readonly label: string}

  const UNSCROLLED: Scroll = {x: 0, y: 0}

  const SCROLLED: Scroll = {x: 40, y: 120}

  const SAID: Said = {tag: 'p', text: 'Per seat', role: 'note', label: 'price'}

  const PLACED: Box = {x: 0, y: 0, w: 80, h: 20}

  const REFLOWED: Box = {x: 4, y: 2, w: 96, h: 24}

  const CARD: Box = {x: 0, y: 0, w: 600, h: 72}

  const REDRAWN: Box = {x: 12, y: 8, w: 640, h: 96}

  const HELD_STYLE = 'S:1f4bd0c7'

  const BODY = 'Type/Body'

  const STYLED: Record<string, unknown> = {styles: {text: HELD_STYLE}}

  const SPELLED = {[HELD_STYLE]: {name: BODY, styleType: 'TEXT'}}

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

  const readDesignTree = (
    node: Record<string, unknown>,
    bounds: Box,
    frame: Record<string, unknown> = {},
  ): Tree<FomNode> => {
    const answer = FigmaNodesDocumentSchema.parse({
      nodes: {
        '1:2': {
          styles: SPELLED,
          document: {
            id: '1:2',
            name: 'Card',
            type: 'FRAME',
            absoluteBoundingBox: {x: 0, y: 0, width: 600, height: 72},
            clipsContent: false,
            ...frame,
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
    const picked = pickFrame(answer, '1:2')
    if (picked === null) throw new Error('the fixture holds no frame')
    return readFomTree(picked, pickStyleNames(answer, '1:2'))
  }

  const readDesignNode = (node: Record<string, unknown>, bounds: Box): FomNode => {
    const read = readDesignTree(node, bounds).root.children[0]
    if (read === undefined) throw new Error('the fixture frame holds no child')
    return read
  }

  const STATES_NO_PAINT: Pick<McpStyles, 'backgroundImage' | 'draws'> = {backgroundImage: null, draws: false}

  const readDesignSourceNode = (shape: Partial<McpShape>, box: Box, classes: readonly string[]): FomNode =>
    readMcpDesign(
      {id: '1:2', kind: 'frame', name: 'Card', box, children: [], ...shape},
      {'1:2': {classes, text: null, ...STATES_NO_PAINT}},
      {},
      FIGMA_DESKTOP_DESIGN_SOURCE,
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

  it('prints a node the desktop design source read as the REST API prints that same unchanged node', () => {
    const atTheDesignSource = readDesignSourceNode({}, CARD, [])
    const redrawn = readDesignSourceNode({}, REDRAWN, [])

    expect(redrawn.box).not.toEqual(atTheDesignSource.box)
    expect(redrawn.fingerprint).toBe(atTheDesignSource.fingerprint)
    expect(atTheDesignSource.fingerprint).toBe(readDesignTree({}, PLACED).root.fingerprint)

    const styled = readDesignTree({}, PLACED, STYLED).root

    expect(styled.styles).toEqual({text: BODY})
    expect(atTheDesignSource.styles).toBeUndefined()
    expect(styled.fingerprint).toBe(atTheDesignSource.fingerprint)

    expect(readDesignSourceNode({name: 'Cost'}, CARD, []).fingerprint).not.toBe(atTheDesignSource.fingerprint)
    expect(readDesignSourceNode({kind: 'group'}, CARD, []).fingerprint).not.toBe(atTheDesignSource.fingerprint)
    expect(readDesignSourceNode({}, CARD, ['overflow-hidden']).fingerprint).not.toBe(atTheDesignSource.fingerprint)
  })

  it('still names the token the design states on the style rung, and says which rung that name came from', () => {
    const styled = readDesignTree({}, PLACED, STYLED).root
    const named = namedByTheDesign(styled, 'font-size')
    if (named === null) throw new Error('the styled fixture names nothing on the style rung')

    expect(named).toEqual({rung: 'style', name: BODY})
    expect(countRungs(styled).styled).toBe(1)
    expect(namedByTheDesign(readDesignTree({}, PLACED).root, 'font-size')).toBeNull()
  })
})
