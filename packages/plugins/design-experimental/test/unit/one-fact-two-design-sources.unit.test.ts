import {readFile} from 'node:fs/promises'
import {Effect, Result} from 'effect'
import {parseSync} from 'oxc-parser'
import {describe, expect, it} from 'vitest'
import {z} from 'zod'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {pickFrame, readFomTree} from '../../src/figma/fom-reader.js'
import {readMcpStyles} from '../../src/figma/mcp-context.js'
import {pickShape, readMcpDesign} from '../../src/figma/mcp-fom.js'
import {namesInTheProse} from '../../src/figma/mcp-code.js'
import {readMcpShapes} from '../../src/figma/mcp-metadata.js'
import {figmaMcpPayloadSource, readHandedInAnswers} from '../../src/figma/mcp-payload.js'
import {FIGMA_DESKTOP_DESIGN_SOURCE} from '../../src/figma/mcp-server.js'
import {INSET_SIDES} from '../../src/model/geometry.js'
import {accountedNodes} from '../../src/model/inventory.js'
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

  const ANOTHER_FRAME = 900_000

  const HandedFixtureSchema = z.object({
    file: z.string(),
    node: z.string(),
    coded: z.string(),
    metadata: z.string(),
    context: z.string(),
    variables: z.string(),
    rested: z.unknown(),
  })

  it('names the fill the REST key cannot, off the answers an agent hands back exactly as the Figma MCP wrote them, trailing prose and all, whether it hands back one answer or three or a pair of responsive frames, and turns a payload too thin to make a design into the call that would complete it', async () => {
    const captured = HandedFixtureSchema.parse(await readFixture('figma-mcp/handed-in.json'))
    const design = {file: captured.file, node: captured.coded}

    const handedBack = (pasted: unknown) => {
      const handed = readHandedInAnswers(pasted)
      if (handed === null) throw new Error('these answers were not claimed by the handed-in design source')
      return Effect.runSync(Effect.result(figmaMcpPayloadSource(handed).read({pasted, ref: design})))
    }

    const readDesign = (pasted: unknown): Tree<FomNode> => {
      const read = handedBack(pasted)
      if (Result.isFailure(read)) throw new Error(read.failure.message)
      return read.success
    }

    const fillToken = (tree: Tree<FomNode>): string | null | 'no solid fill' => {
      const fill = tree.byKey[captured.coded]?.fills[0]
      return fill?.layer === 'solid' ? fill.color.token : 'no solid fill'
    }

    const rested = throughTheRestDesignSource(captured.rested, captured.coded)

    expect(
      fillToken(rested),
      'the REST answer states this fill as a variable id and the key cannot spell it, so the design source that answered names the fill nothing at all, which is the gap the caller is asked to close',
    ).toBe(null)

    const whole = readDesign([captured.metadata, captured.context, captured.variables])
    const structure = readDesign(captured.metadata)
    const units = (tree: Tree<FomNode>, region: string) => accountedNodes({tree, region})[0]?.units ?? 0
    expect(Object.keys(structure.byKey)).toEqual(Object.keys(whole.byKey))
    expect(
      units(structure, captured.coded),
      'get_metadata states the instance, its name and its box and nothing beneath it, which no code answer would have expanded either, so the page owes whatever that instance draws whether or not one was handed in',
    ).toBe(1)
    expect(
      units(whole, captured.coded),
      'the code answer is what gives the frame its paint and the text node its words, so the same three nodes owe those two units with it and neither without',
    ).toBe(3)

    expect(
      fillToken(whole),
      'the three answers handed back as the agent received them, each still carrying the prose the server appended to it, name the fill the REST key could not: the class states var(--other-colors/blue/blue-500-10) and the defs answer spells that name as the file defines it',
    ).toBe('Other colors/blue/blue-500-10')

    expect(
      whole.byKey[captured.coded.replace('2496', '2498')]?.text?.content,
      'the words of the text node survive the prose the parser would otherwise have refused the whole answer over',
    ).toBe('Creativity')

    expect(
      whole.served?.designSource,
      'the design says which source answered it, and answers handed in are their own source rather than the desktop server they were never read from',
    ).toBe('the Figma MCP the agent holds')

    const named = (tree: Tree<FomNode>) =>
      (tree.unread ?? []).flatMap((said) => (said.instead === undefined ? [] : [said.instead.calls.join('+')]))

    expect(
      named(whole),
      'a payload carrying all three answers leaves no call for the caller to make, so no entry of unread names one',
    ).toEqual([])

    const withoutDefs = readDesign([captured.metadata, captured.context])

    expect(
      fillToken(withoutDefs),
      'without the defs answer the class still names the variable, so the design names the fill by the name the class writes rather than by the one the file defines',
    ).toBe('other-colors/blue/blue-500-10')

    expect(
      named(withoutDefs),
      'and the one call that would spell it as the file does is named back to the caller rather than left as a silence',
    ).toEqual(['get_variable_defs'])

    const codeAlone = handedBack(captured.context)
    const refusal = Result.isFailure(codeAlone) ? codeAlone.failure.message : 'it read a design'

    expect(
      refusal,
      'one answer is accepted on its own, and a design states where every node is laid out, which only get_metadata carries, so an answer handed back without it is refused by naming the call that would complete it instead of by refusing its shape',
    ).toContain('get_metadata was not among them')

    expect(
      namesInTheProse(captured.context),
      'the server writes the text style the design names into the prose it appends after the code, so the reader takes the name from there rather than truncating the answer at the first line that is not code',
    ).toHaveProperty(['extra/4xl'], 'Extra/4xl')

    const asTheServerSpellsThem = `These styles are contained in the design: Extra/4xl: Font(family: "font/font Name/font name", style: font/weight/regular, size: font/size/sm, letterSpacing: font/letter spacing/small), Heading Large/bold: Font(family: "font/font Name/font name", style: font/weight/Bold, size: font/size/4xl, letterSpacing: font/letter spacing/regular), shadow/xs: Effect(type: DROP_SHADOW, offset: (0, 1), radius: 2, spread: 0), small/medium: Font(family: "font/font Name/font name", style: font/weight/Medium, size: font/size/sm, letterSpacing: font/letter spacing/small).`

    expect(
      namesInTheProse(asTheServerSpellsThem),
      'a style the file names with a space reads as one name and so does one the file names with a slash, and the sentence states them in a list, so each name starts where the list says it does rather than carrying the tail of the style spelled before it, and the effect spelled between two fonts is no font and names nothing',
    ).toEqual({
      'extra/4xl': 'Extra/4xl',
      'heading-large/bold': 'Heading Large/bold',
      'small/medium': 'small/medium',
    })

    const renumbered = (text: string) =>
      text.replaceAll(
        /(?<page>\d+):(?<layer>\d+)/gu,
        (_whole, page: string, layer: string) => `${String(Number(page) + ANOTHER_FRAME)}:${layer}`,
      )

    const sibling = {
      metadata: renumbered(captured.metadata),
      context: renumbered(captured.context),
      node: renumbered(captured.coded),
    }

    const pair = [captured.metadata, sibling.metadata, captured.context, sibling.context, captured.variables]

    const bothFrames = (ref: string): Tree<FomNode> => {
      const handed = readHandedInAnswers(pair)
      if (handed === null) throw new Error('these answers were not claimed by the handed-in design source')
      const read = Effect.runSync(
        Effect.result(figmaMcpPayloadSource(handed).read({pasted: pair, ref: {file: captured.file, node: ref}})),
      )
      if (Result.isFailure(read)) throw new Error(read.failure.message)
      return read.success
    }

    expect(
      [units(bothFrames(captured.coded), captured.coded), units(bothFrames(sibling.node), sibling.node)],
      'every responsive frame of one document is read from its own design context answer, so neither frame loses its units to the prose the server appended to the other frame’s answer',
    ).toEqual([3, 3])

    const taggedPair = {
      figma: 'mcp',
      file: captured.file,
      node: captured.coded,
      metadata: [captured.metadata, sibling.metadata],
      context: [captured.context, sibling.context],
      variables: captured.variables,
    }

    const readTagged = (node: string) => {
      const handed = readHandedInAnswers(taggedPair)
      if (handed === null) throw new Error('these answers were not claimed by the handed-in design source')
      const read = Effect.runSync(
        Effect.result(figmaMcpPayloadSource(handed).read({pasted: taggedPair, ref: {file: captured.file, node}})),
      )
      if (Result.isFailure(read)) throw new Error(read.failure.message)
      return read.success
    }

    expect(
      [units(readTagged(captured.coded), captured.coded), units(readTagged(sibling.node), sibling.node)],
      'a payload tagged with one file and node says which design its answers are about and never which design a caller asked for, so a call naming several frames reads each one from the answers that state it rather than reading the tagged frame over and over',
    ).toEqual([3, 3])

    const ANOTHER = '404:404'

    const substituted = readTagged(ANOTHER)

    expect(
      (substituted.unreached ?? []).map((said) => said.reason),
      'the tag still answers for a node these answers state nothing about, and the region that comes back is never silently another one: unreached names the node this design is evidence about',
    ).toEqual([expect.stringContaining(captured.coded)])
  })
})
