import {readFile} from 'node:fs/promises'
import {parseSync} from 'oxc-parser'
import {describe, expect, it} from 'vitest'
import {z} from 'zod'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {pickFrame, readFomTree} from '../../src/figma/fom-reader.js'
import {readMcpStyles} from '../../src/figma/mcp-context.js'
import {pickShape, readMcpDesign} from '../../src/figma/mcp-fom.js'
import {readMcpShapes} from '../../src/figma/mcp-metadata.js'
import {FIGMA_DESKTOP_DESIGN_SOURCE} from '../../src/figma/mcp-server.js'
import {INSET_SIDES} from '../../src/model/geometry.js'
import type {FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'

describe('a fact means one thing whichever design source read it', () => {
  const AnswerSchema = z.array(z.string())

  const readFixture = async (path: string): Promise<unknown> =>
    JSON.parse(await readFile(new URL(`../fixtures/${path}`, import.meta.url), 'utf8'))

  const readAnswer = async (path: string): Promise<readonly string[]> => AnswerSchema.parse(await readFixture(path))

  const styledByTheCode = (code: string) =>
    readMcpStyles(parseSync('design-context.tsx', code, {sourceType: 'module', lang: 'tsx'}).program, code)

  const throughTheRestDesignSource = (document: unknown, node: string): Tree<FomNode> => {
    const frame = pickFrame(FigmaNodesDocumentSchema.parse(document), node)
    if (frame === null) throw new Error(`the node answer holds no ${node}`)
    return readFomTree(frame)
  }

  const throughTheDesktopDesignSource = (input: {
    readonly metadata: string
    readonly context: string
    readonly node: string
  }): Tree<FomNode> => {
    const shape = pickShape(readMcpShapes(input.metadata), input.node)
    if (shape === null) throw new Error(`the metadata holds no ${input.node}`)
    return readMcpDesign(shape, styledByTheCode(input.context), {}, FIGMA_DESKTOP_DESIGN_SOURCE).tree
  }

  const everyNode = (tree: Tree<FomNode>): readonly FomNode[] => Object.values(tree.byKey)

  const laidOut = (tree: Tree<FomNode>): readonly FomNode[] =>
    everyNode(tree).filter((node) => node.autoLayout !== null)

  const CARD = '1:1'

  const RESTED = {
    nodes: {
      [CARD]: {
        document: {
          id: CARD,
          name: 'Card',
          type: 'FRAME',
          absoluteBoundingBox: {x: 0, y: 0, width: 320, height: 200},
          clipsContent: true,
          layoutMode: 'VERTICAL',
          itemSpacing: 12,
          effects: [{type: 'DROP_SHADOW', radius: 8, offset: {x: 0, y: 4}, color: {r: 0, g: 0, b: 0, a: 1}}],
          children: [
            {
              id: '1:2',
              name: 'Row',
              type: 'FRAME',
              absoluteBoundingBox: {x: 0, y: 0, width: 320, height: 48},
              clipsContent: false,
              layoutMode: 'HORIZONTAL',
              itemSpacing: 8,
              paddingLeft: 24,
              paddingRight: 24,
              children: [
                {
                  id: '1:3',
                  name: 'Label',
                  type: 'TEXT',
                  absoluteBoundingBox: {x: 24, y: 14, width: 74, height: 20},
                  characters: 'Label',
                  style: {fontSize: 14},
                },
                {
                  id: '1:4',
                  name: 'Marks',
                  type: 'GROUP',
                  absoluteBoundingBox: {x: 120, y: 16, width: 16, height: 16},
                  children: [
                    {
                      id: '1:5',
                      name: 'mark',
                      type: 'VECTOR',
                      absoluteBoundingBox: {x: 120, y: 16, width: 16, height: 16},
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    },
  }

  const METADATA = [
    `<frame id="${CARD}" name="Card" x="0" y="0" width="320" height="200">`,
    '  <frame id="1:2" name="Row" x="0" y="0" width="320" height="48">',
    '    <text id="1:3" name="Label" x="24" y="14" width="74" height="20" />',
    '    <group id="1:4" name="Marks" x="120" y="16" width="16" height="16">',
    '      <vector id="1:5" name="mark" x="0" y="0" width="16" height="16" />',
    '    </group>',
    '  </frame>',
    '</frame>',
  ].join('\n')

  const CONTEXT = `function Card() {
  return (
    <div className="bg-[#ffffff] flex flex-col gap-[12px] overflow-clip relative shadow-[0px_4px_8px_#000000]" id="node-1_1">
      <div className="content-stretch flex items-center justify-center px-[24px] relative" data-node-id="1:2">
        <p className="relative text-[length:14px]" data-node-id="1:3">
          Label
        </p>
      </div>
    </div>
  )
}`

  const readSpreads = (node: FomNode): readonly (number | null)[] =>
    node.effects.flatMap((effect) => ('spread' in effect ? [effect.spread] : []))

  it('reads the clipping, the padding and the shadow spread of one design the same way through the REST design source and through the Figma desktop design source, keeps unread for the one kind that clips and did not say, and reads every side of a padding the design source omitted as the zero each notation defaults it to', async () => {
    const rested = throughTheRestDesignSource(RESTED, CARD)
    const desktop = throughTheDesktopDesignSource({metadata: METADATA, context: CONTEXT, node: CARD})

    const clipping = (tree: Tree<FomNode>) => everyNode(tree).map((node) => [node.key, node.clips] as const)

    expect(
      Object.fromEntries(clipping(desktop)),
      'the two design sources state one clipping for every node of this design: the card clips, the row does not, and the kinds that hold nothing in clip nothing whether this design source wrote code for them or not',
    ).toEqual(Object.fromEntries(clipping(rested)))

    const padding = (tree: Tree<FomNode>) => laidOut(tree).map((node) => [node.key, node.autoLayout?.padding] as const)

    expect(
      Object.fromEntries(padding(desktop)),
      'the card writes no padding utility and the row writes one across and none down, and both design sources read the omitted sides as the zero their notation defaults them to rather than one design source assuming it and the other calling it unread',
    ).toEqual(Object.fromEntries(padding(rested)))

    expect(
      readSpreads(desktop.root),
      'a box-shadow written with three lengths and a drop shadow answered with no spread field are both a spread of zero, which is what Figma defaults an unspecified spread to',
    ).toEqual(readSpreads(rested.root))

    const bare = throughTheDesktopDesignSource({
      metadata: [
        '<frame id="2:1" name="Panel" x="0" y="0" width="100" height="100">',
        '  <group id="2:2" name="Marks" x="0" y="0" width="16" height="16" />',
        '</frame>',
      ].join('\n'),
      context: CONTEXT,
      node: '2:1',
    })

    expect(
      bare.byKey['2:1']?.clips,
      'this design source wrote no code for a frame, which is a kind that clips, so whether it clips went unread rather than reading as a frame that clips nothing',
    ).toBe(null)

    expect(
      bare.byKey['2:2']?.clips,
      'a group holds nothing in whatever the design source says, so the same silence over a group is no unread fact at all',
    ).toBe(false)

    const pricing = throughTheRestDesignSource(await readFixture('figma/pricing.json'), '')

    expect(
      laidOut(pricing).flatMap((node) =>
        INSET_SIDES.flatMap((side) => (node.autoLayout?.padding?.[side] === null ? [`${node.key} ${side}`] : [])),
      ),
      'the REST answer Figma gives this page omits every padding side it leaves at zero, and the design source reads each of them as that zero rather than as a side it never read',
    ).toEqual([])

    const page = throughTheDesktopDesignSource({
      metadata: (await readAnswer('playground/2547-18347.get_metadata.json')).join('\n'),
      context: (await readAnswer('playground/2547-18347.get_design_context.json'))[0] ?? '',
      node: '2547:18347',
    })

    expect(
      laidOut(page).flatMap((node) =>
        INSET_SIDES.flatMap((side) => (node.autoLayout?.padding?.[side] === null ? [`${node.key} ${side}`] : [])),
      ),
      'the design context Figma recorded for this page writes a padding utility only where the design pads, and the design source reads the sides it leaves out the way the REST answer for the same design would',
    ).toEqual([])
  })
})
