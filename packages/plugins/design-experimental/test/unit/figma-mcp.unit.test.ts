import {z} from 'zod'
import {parseSync} from 'oxc-parser'
import {Effect, Result} from 'effect'
import type {Program} from 'oxc-parser'
import {readFile} from 'node:fs/promises'
import {describe, expect, it} from 'vitest'
import {designErrors} from '../../src/errors/errors.js'
import {variableKey} from '../../src/figma/mcp-paint.js'
import {readMcpFacts} from '../../src/figma/mcp-facts.js'
import {NO_DIALECT} from '../../src/pairing/tolerances.js'
import {readMcpStyles} from '../../src/figma/mcp-context.js'
import {readNodesDocument} from '../../src/figma/figma-api.js'
import {ladderResolver} from '../../src/resolve/ladder-resolver.js'
import {pickShape, readMcpDesign} from '../../src/figma/mcp-fom.js'
import {pickFrame, readFomTree} from '../../src/figma/fom-reader.js'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {readStatedRows, StatedRowSchema} from '../../src/tools/stated.js'
import {readMcpShapes, unexpandedUnder} from '../../src/figma/mcp-metadata.js'
import {figmaMcpPayloadSource, readHandedInAnswers} from '../../src/figma/mcp-payload.js'
import {readWindowDocument, type WindowFigma, type WindowNode} from '../../src/figma/window-document.js'
import {DEV_MODE_SERVER, devModeConnection, FIGMA_DESKTOP_DESIGN_SOURCE} from '../../src/figma/mcp-server.js'

describe('the payloads Figma itself answers with', () => {
  const AnswerSchema = z.array(z.string())

  const CallSchema = z.object({content: z.array(z.object({text: z.string()}))})

  const RecordedCallsSchema = z.object({metadata: CallSchema, context: CallSchema, variables: CallSchema})

  const VariableTableSchema = z.record(z.string(), z.string())

  const ExpandedAnswersSchema = z.object({metadata: z.array(z.string()), context: z.string()})

  const readFixture = async (path: string): Promise<unknown> =>
    JSON.parse(await readFile(new URL(`../fixtures/${path}`, import.meta.url), 'utf8'))

  const readAnswer = async (path: string): Promise<readonly string[]> => AnswerSchema.parse(await readFixture(path))

  const readCalls = async (path: string) => {
    const held = RecordedCallsSchema.parse(await readFixture(path))
    const spoken = (call: z.infer<typeof CallSchema>): readonly string[] => call.content.map((part) => part.text)
    return {metadata: spoken(held.metadata), context: spoken(held.context), variables: spoken(held.variables)}
  }

  const spelledVariables = (defs: readonly string[]): Readonly<Record<string, string>> =>
    Object.fromEntries(
      Object.keys(VariableTableSchema.parse(JSON.parse(defs[0] ?? '{}'))).map(
        (name) => [variableKey(name), name] as const,
      ),
    )

  const readCode = (code: string): readonly [Program, string] => [
    parseSync('design-context.tsx', code, {sourceType: 'module', lang: 'tsx'}).program,
    code,
  ]

  const styledByTheCode = (code: string) => readMcpStyles(...readCode(code))

  const grownFrom = (answers: {
    readonly metadata: readonly string[]
    readonly context: readonly string[]
    readonly variables: readonly string[]
    readonly node: string
  }) => {
    const shape = pickShape(readMcpShapes(answers.metadata.join('\n')), answers.node)
    if (shape === null) throw new Error(`the recorded metadata holds no ${answers.node}`)
    return readMcpDesign(
      shape,
      styledByTheCode(answers.context[0] ?? ''),
      spelledVariables(answers.variables),
      FIGMA_DESKTOP_DESIGN_SOURCE,
    )
  }

  describe('what the REST API answers is read as a document, and an answer of another shape is a failure that names it', () => {
    const ref = {file: 'HBeYlIjwvMMmpWfNDXaOdS', node: '2547:18347'}

    const read = (body: unknown) => Effect.runSync(Effect.result(readNodesDocument(body, ref)))

    it('parses the node answer into the document the reader asks of it, and fails by name on an answer of another Figma call rather than serving a document with no nodes in it', async () => {
      const parsed = read({
        nodes: {
          '2547:18347': {
            document: {
              id: '2547:18347',
              name: 'Device=Mobile, Mode=Light',
              type: 'FRAME',
              absoluteBoundingBox: {x: 20, y: 20, width: 375, height: 1356},
            },
          },
        },
      })

      expect(Result.isSuccess(parsed) && Object.keys(parsed.success.nodes)).toEqual(['2547:18347'])

      const context = read(await readAnswer('playground/2547-18347.get_design_context.json'))

      expect(
        Result.isFailure(context),
        'the design context answer is a list of code strings and no node document at all, so reading it is a failure rather than a document whose nodes are empty',
      ).toBe(true)
      expect(Result.isFailure(context) && context.failure.code).toBe(designErrors.UNPARSED.code)
      expect(
        Result.isFailure(context) && context.failure.message,
        'the failure names the design it was reading, so a reader of the log knows which file and node the answer came from',
      ).toContain(`the design at ${ref.file}/${ref.node}`)

      const unnamed = read({nodes: {'2547:18347': {document: {name: 'Device=Mobile, Mode=Light', type: 'FRAME'}}}})

      expect(
        Result.isFailure(unnamed),
        'a node the answer gives no id for is refused where it enters, because nothing downstream can key a node whose key is missing',
      ).toBe(true)
    })
  })

  describe('the frame a node document serves', () => {
    const readDocument = (nodes: Record<string, unknown>) => FigmaNodesDocumentSchema.parse({nodes})

    const frameAt = (id: string, over: Record<string, unknown> = {}) => ({
      document: {
        id,
        name: id,
        type: 'FRAME',
        absoluteBoundingBox: {x: 100, y: 200, width: 300, height: 400},
        ...over,
      },
    })

    it('serves the frame whose id the call names rather than the first the answer holds, descends past a wrapper the answer gives no box for, and serves nothing for an answer that holds the node as null', () => {
      const two = readDocument({'1:1': frameAt('1:1'), '2:2': frameAt('2:2')})

      expect(pickFrame(two, '2:2')?.id, 'the node asked for is the node served, whatever order the answer holds').toBe(
        '2:2',
      )

      const wrapped = readDocument({
        '1:1': {document: {id: '1:1', name: 'Canvas', type: 'CANVAS', children: [frameAt('3:3').document]}},
      })

      expect(
        pickFrame(wrapped, '1:1')?.id,
        'a canvas states no bounding box, so this lookup descends past it; a design source refuses a node that names a page before it ever asks for the frame under one',
      ).toBe('3:3')

      expect(pickFrame(readDocument({'1:1': null}), '1:1')).toBeNull()

      const nested = readDocument({
        '1:1': frameAt('1:1', {
          children: [
            {
              id: '4:4',
              name: 'Unplaced group',
              type: 'GROUP',
              children: [
                {
                  id: '5:5',
                  name: 'Label',
                  type: 'TEXT',
                  characters: 'Buy now',
                  style: {fontSize: 16},
                  absoluteBoundingBox: {x: 140, y: 220, width: 80, height: 20},
                },
              ],
            },
            {
              id: '6:6',
              name: 'Hidden',
              type: 'FRAME',
              visible: false,
              absoluteBoundingBox: {x: 100, y: 200, width: 10, height: 10},
            },
          ],
        }),
      })
      const frame = pickFrame(nested, '1:1')
      if (frame === null) throw new Error('the document holds no frame')
      const tree = readFomTree(frame)

      expect(
        Object.keys(tree.byKey),
        'a group the answer gives no box for is no node of the design and its children still are, and a node drawn invisible is not read at all',
      ).toEqual(['5:5', '1:1'])
      expect(tree.root.box, 'the frame is its own origin').toEqual({x: 0, y: 0, w: 300, h: 400})
      expect(tree.byKey['5:5']?.box, 'and every node under it is placed against that origin').toEqual({
        x: 40,
        y: 20,
        w: 80,
        h: 20,
      })
    })
  })

  describe('the structure the metadata XML carries', () => {
    it('reads one shape tree out of the whole answer, drops the nodes Figma drew hidden, and finds a node the tree holds deep inside it', async () => {
      const button = await readCalls('figma-mcp/button.json')
      const [root] = readMcpShapes(button.metadata.join('\n'))

      expect(
        root?.id,
        'the answer carries two sentences of advice beside its one tree, and neither sentence is a shape',
      ).toBe('2423:2754')
      expect(root?.kind, 'a <symbol> is the component Figma states a variant of').toBe('component')
      expect(root?.box).toEqual({x: 419, y: 20, w: 122, h: 48})
      expect(
        root?.children.map((child) => [child.id, child.kind]),
        'both arrow instances carry hidden="true", so the label is the only child this design has',
      ).toEqual([['2423:2758', 'text']])

      const pricing = await readAnswer('playground/2547-18347.get_metadata.json')
      const shapes = readMcpShapes(pricing.join('\n'))

      expect(shapes.map((shape) => shape.id)).toEqual(['2547:18347'])
      expect(pickShape(shapes, '2785:1723')).toMatchObject({
        kind: 'text',
        name: 'Pick the plan that fits your start-up',
        box: {x: 60, y: 0, w: 224, h: 72},
      })

      const expanding = ExpandedAnswersSchema.parse(await readFixture('figma-mcp/an-instance-expands.json'))
      const [frameAnswer] = expanding.metadata
      const alone = pickShape(readMcpShapes(frameAnswer ?? ''), '2683:2123')
      if (alone === null) throw new Error('the frame answer holds no 2683:2123')

      expect(
        unexpandedUnder(alone),
        'get_metadata leaves every component instance of this frame self-closing, and each is a node a further call of the same tool answers the parts of',
      ).toEqual([
        '2682:18949',
        '2670:886',
        '2670:12774',
        '2670:12802',
        '2670:12770',
        '2670:13323',
        '2682:13457',
        '2682:14152',
      ])

      const grafted = readMcpShapes(expanding.metadata.join('\n'))
      const whole = pickShape(grafted, '2683:2123')
      if (whole === null) throw new Error('the handed-in answers hold no 2683:2123')

      expect(
        grafted.map((shape) => shape.id),
        'an answer whose node another answer states is grafted under it and is no root of its own',
      ).toEqual(['2683:2123'])
      expect(unexpandedUnder(whole), 'nothing of this frame is left self-closing').toEqual([])
      expect(
        pickShape(grafted, '2682:13457')?.children.map((child) => [child.id, child.kind]),
        'a child of an instance states its id as the instance path Figma gives it',
      ).toEqual([
        ['I2682:13457;2523:7363', 'text'],
        ['I2682:13457;2523:7364', 'frame'],
      ])
      expect(
        pickShape(grafted, 'I2682:18949;2547:738'),
        'the arrows of the badge carry hidden="true", so expanding it adds its label and neither arrow',
      ).toBeNull()
      expect(pickShape(grafted, 'I2682:13457;2570:1443;2425:4194')?.kind, 'expansion is recursive').toBe('vector')
      expect(
        Object.keys(styledByTheCode(expanding.context)),
        'get_design_context writes the parts of an instance under that same instance path, and the code reader keys every one of them',
      ).toEqual(['2683:3326', 'I2683:3326;2523:7255', 'I2683:3326;2523:7256', 'I2683:3326;2570:1436'])
    })
  })

  describe('a design read from an answer taken above the frame it names', () => {
    const SelfClosingSchema = z.object({
      page: z.array(z.string()),
      frame: z.array(z.string()),
      parts: z.array(z.string()),
    })

    const FILE = 'OeGlUQ32uOTCQS1uxqMzTL'

    const FRAME = '2683:2896'

    const readHandedBack = (parts: readonly string[]) => {
      const pasted = [...parts]
      const handed = readHandedInAnswers(pasted)
      if (handed === null) throw new Error('these answers were not claimed by the handed-in design source')
      const read = Effect.runSync(
        Effect.result(figmaMcpPayloadSource(handed).read({pasted, ref: {file: FILE, node: FRAME}})),
      )
      if (Result.isFailure(read)) throw new Error(read.failure.message)
      return read.success
    }

    it('says the design states nothing inside it, because a shallow answer and a page with nothing wrong both answer no departure, and says nothing of the kind once the frame own answer carries its parts', async () => {
      const held = SelfClosingSchema.parse(await readFixture('figma-mcp/a-page-states-a-frame-self-closing.json'))
      const shallow = readHandedBack(held.page)

      expect(
        Object.keys(shallow.byKey).length,
        'get_metadata answered at the page states every frame on it self-closing, so the frame this design names reads as one node with nothing beneath it',
      ).toBe(1)
      expect(
        (shallow.unreached ?? []).map((said) => said.designSource),
        'a design of one node is named in unreached, which a reader is told to read before concluding a frame states nothing, and not in unread beside the facts this design source never carries',
      ).toEqual(['the Figma MCP the agent holds'])
      expect(
        shallow.unreached?.[0]?.reason,
        'the row says which node states nothing inside it, the region that node names, and the call that states its parts, so a reader knows what to do about it',
      ).toContain(`nothing inside ${FRAME} with an area of its own`)
      expect(shallow.unreached?.[0]?.reason).toContain('1440 by 604')
      expect(shallow.unreached?.[0]?.reason).toContain(`get_metadata answered at ${FRAME} itself`)

      const whole = readHandedBack(held.frame)

      expect(
        Object.keys(whole.byKey).length,
        'the same call answered at the frame states the fifteen nodes Figma draws inside it',
      ).toBe(15)
      expect(
        whole.unreached ?? [],
        'a design that states what it holds is reached, and nothing about its depth is said at all',
      ).toEqual([])

      const expanded = readHandedBack([...held.frame, ...held.parts])

      expect(
        Object.keys(expanded.byKey).length,
        'and the instance this frame holds carries its own two visible parts once its answer is handed in beside the frame',
      ).toBe(17)
      expect(expanded.unreached ?? []).toEqual([])
    })
  })

  describe('every frame the recorded answers hold', () => {
    const frames = [
      {node: '2547:18347', device: 'Mobile', width: 375, height: 1356, nodes: 77},
      {node: '2547:18348', device: 'Desktop', width: 1440, height: 668, nodes: 76},
      {node: '2547:18354', device: 'Mobile', width: 375, height: 2044, nodes: 91},
      {node: '2547:18355', device: 'Desktop', width: 1440, height: 924, nodes: 91},
    ]

    it('parses into a design of every shape its metadata states, at the size that metadata gives, whether the code answer names its nodes in a data attribute or in a conditional id', async () => {
      for (const frame of frames) {
        const named = frame.node.replace(':', '-')
        const design = grownFrom({
          metadata: await readAnswer(`playground/${named}.get_metadata.json`),
          context: await readAnswer(`playground/${named}.get_design_context.json`),
          variables: await readAnswer(`playground/${named}.get_variable_defs.json`),
          node: frame.node,
        })

        expect(design.tree.root.key, `${frame.node} is the node its own answers describe`).toBe(frame.node)
        expect(design.tree.root.box).toEqual({x: 0, y: 0, w: frame.width, h: frame.height})
        expect(design.tree.root.variants).toEqual({Device: frame.device, Mode: 'Light'})
        expect(
          Object.keys(design.tree.byKey).length,
          `every shape ${frame.node} states is a node of its design and none is dropped`,
        ).toBe(frame.nodes)
        expect(
          design.tree.root.sizing,
          'the width class of this frame sits in the branch its own id sits in, so the frame states the width it was drawn at',
        ).toEqual({h: 'fixed', v: null})
      }
    })
  })

  describe('the design three answers grow for one component', () => {
    it('states the variant whose id the code writes in the branch Figma rendered, with the auto-layout, the radius and the colours that branch writes, and gives every bound property the name the variable table spells it with', async () => {
      const button = await readCalls('figma-mcp/button.json')
      const design = grownFrom({...button, node: '2423:2754'})
      const root = design.tree.root

      expect(root.key).toBe('2423:2754')
      expect(root.kind).toBe('component')
      expect(root.box).toEqual({x: 0, y: 0, w: 122, h: 48})
      expect(root.variants, 'the name Figma gives the variant states which variant it is').toEqual({
        Style: 'Default',
        Size: 'Extra Large',
        State: 'Default',
        Shape: 'Round',
      })
      expect(
        root.autoLayout,
        'the code writes this variant its own gap and padding inside a conditional, and the branch carrying this id is the branch its classes come from',
      ).toEqual({
        axis: 'row',
        gap: 8,
        padding: {top: 0, right: 24, bottom: 0, left: 24},
        align: 'center',
        justify: 'center',
        wrap: false,
        grow: false,
      })
      expect(root.clips).toBe(true)
      expect(root.radius).toEqual({'top-left': 8, 'top-right': 8, 'bottom-right': 8, 'bottom-left': 8})
      expect(
        root.fills,
        'the fill names the variable the way the table Figma sent spells it, the same name the row below reads for the same property, because one fact of one node does not get two spellings',
      ).toEqual([{layer: 'solid', color: {r: 3, g: 7, b: 18, a: 1, token: 'Default/Background'}}])
      expect(
        root.sizing,
        'the code writes a fixed height for this button and no width class at all, so one axis states a growth and the other stays unread rather than reading as a default',
      ).toEqual({h: null, v: 'fixed'})
      expect(
        root.variables,
        'the class writes the variable lowercased and dashed and the table Figma sent spells it with its capitals, so the design carries the name a reader can look up',
      ).toEqual({
        fills: 'Default/Background',
        paddingTop: 'Padding/0px',
        paddingBottom: 'Padding/0px',
        paddingLeft: 'Padding/24px',
        paddingRight: 'Padding/24px',
        itemSpacing: 'Padding/8px',
        cornerRadius: 'radius/radius-8',
      })

      const label = design.tree.byKey['2423:2758']

      expect(label?.box).toEqual({x: 24, y: 14, w: 74, h: 20})
      expect(label?.text).toEqual({
        content: 'Button CTA',
        case: 'original',
        align: null,
        typography: {
          family: 'Google Sans:Medium',
          weight: null,
          size: 14,
          lineHeight: 20,
          letterSpacing: 0,
          italic: null,
          style: null,
          postScript: null,
          capHeight: null,
          baseline: null,
        },
      })
      expect(
        label?.variables,
        'a table key written with a space and a capital is still the key the class names, because both sides are read the same way',
      ).toEqual({
        fills: 'Default/Content',
        fontFamily: 'font/font Name/font name',
        fontSize: 'font/size/sm',
        fontWeight: 'font/weight/Medium',
        lineHeight: 'font/lineheight/sm',
        letterSpacing: 'font/letter spacing/small',
      })
      expect(design.absence).toEqual({
        nodes: 2,
        withoutStyles: 0,
        textNodes: 1,
        textWithoutContent: 0,
        withoutSizing: 1,
      })
    })
  })

  describe('the design three answers grow for a whole page', () => {
    it('places every node against the frame it was asked for, reads the words and the type a text node states, and names the nodes the design context left it nothing to read rather than leaving them silently bare', async () => {
      const design = grownFrom({
        metadata: await readAnswer('playground/2547-18347.get_metadata.json'),
        context: await readAnswer('playground/2547-18347.get_design_context.json'),
        variables: await readAnswer('playground/2547-18347.get_variable_defs.json'),
        node: '2547:18347',
      })
      const root = design.tree.root

      expect(root.key).toBe('2547:18347')
      expect(root.box).toEqual({x: 0, y: 0, w: 375, h: 1356})
      expect(root.variants).toEqual({Device: 'Mobile', Mode: 'Light'})
      expect(root.autoLayout).toEqual({
        axis: 'column',
        gap: null,
        padding: {top: 0, right: 0, bottom: 0, left: 0},
        align: 'center',
        justify: 'start',
        wrap: false,
        grow: false,
      })
      expect(root.sizing).toEqual({h: 'fixed', v: null})
      expect(root.fills).toEqual([{layer: 'solid', color: {r: 255, g: 255, b: 255, a: 1, token: 'background'}}])
      expect(
        design.tree.byKey['2359:86']?.variables,
        'every padding and gap of the banner is bound, and each one carries the name its own variable has rather than one name for the node',
      ).toEqual({
        itemSpacing: 'Padding/32px',
        paddingTop: 'Padding/32px',
        paddingBottom: 'Padding/32px',
        paddingLeft: 'Padding/16px',
        paddingRight: 'Padding/16px',
      })

      const feature = design.tree.byKey['2547:17690']

      expect(feature?.text?.content).toBe('Design Updates')
      expect(feature?.text?.typography).toEqual({
        family: 'Google Sans:Regular',
        weight: null,
        size: 16,
        lineHeight: 24,
        letterSpacing: 0,
        italic: null,
        style: null,
        postScript: null,
        capHeight: null,
        baseline: null,
      })
      expect(
        feature?.sizing,
        'the class that fills a row names no axis of its own, so the axis comes from the frame this node sits in',
      ).toEqual({h: 'fill', v: null})

      const headline = design.tree.byKey['2785:1723']

      expect(headline?.box, 'a node is placed through every frame between it and the frame the call named').toEqual({
        x: 76,
        y: 76,
        w: 224,
        h: 72,
      })
      expect(
        headline?.text?.content,
        'the words of this headline sit in paragraphs and spans the code nests inside the node, which is how this design source writes any text of more than one line, so they are read from there rather than counted as words it states nowhere',
      ).toBe('Pick the plan that fits your start-up')
      expect(
        headline?.text?.typography.family,
        'and the type it is set in is still stated, because the two are read from different places and one of them answered',
      ).toBe('Google Sans:Medium')

      expect(
        design.absence.textNodes,
        'every text node the metadata states is counted as one, because what the design source could not read is said as a share of them',
      ).toBe(21)

      expect(
        design.tree.unread?.map((said) => said.how),
        'this design source states two facts it carries for no node at all, then the facts it carries for some nodes and not for others, in that order, and it states nothing about words it could not read because it read the words of every text node of this frame',
      ).toEqual(['uncarried', 'uncarried', 'unspoken', 'unspoken', 'unshaped'])

      const [unexpressed, unnamed, unsized, unclear, undrawn] = design.tree.unread ?? []

      expect(
        unexpressed?.facts,
        'the facts this design source writes no class for anywhere are stated once for the design, not once per node',
      ).toEqual(['reflow', 'constraints', 'ink'])
      expect({reflow: root.reflow, constraints: root.constraints, ink: root.ink}).toEqual({
        reflow: null,
        constraints: null,
        ink: null,
      })
      expect(
        unclear?.how === 'unspoken' && unclear.nodes.length,
        'an opacity is a utility this design source writes only where Figma states one below full, so the nodes with none state no opacity rather than a full one, and this frame states none for any of its nodes',
      ).toBe(design.absence.nodes)
      expect(root.opacity).toBeNull()
      expect(
        undrawn?.nodes,
        'the icons of this page are drawn with an exported asset of their own, so each is named here instead of answering a node painted with nothing',
      ).toEqual([
        '2359:110',
        '2547:17689',
        '2547:17692',
        '2547:17695',
        '2547:17698',
        '2547:17701',
        '2547:17704',
        '2359:156',
        '2547:17717',
        '2547:17720',
        '2547:17723',
        '2547:17726',
        '2547:17729',
        '2547:17732',
      ])
      expect(
        unnamed?.facts,
        'the names this design source reads are the one fact it states separately, because the defs table it reads them from names no owning node, so which style a node was given is unreadable here and the REST design source reads it',
      ).toEqual(['tokens'])
      expect(unnamed?.reason).toContain('the REST API reads the style a node was given')
      expect(
        design.absence.textWithoutContent,
        'a node whose words the code writes anywhere under it, in nested paragraphs or in a template the reader resolves, is not a node whose words it could not read',
      ).toBe(0)
      expect(
        unsized?.facts,
        'the growth word it writes on some nodes and not on others is said of those nodes, so a node that states no growth is not read as one that grows at a fixed size',
      ).toEqual(['sizing'])
      expect(unsized?.how === 'unspoken' && unsized.nodes.length).toBe(design.absence.withoutSizing)
    })
  })
  describe('what the code states a node is painted with', () => {
    const paintedFrame = async (node: string) =>
      grownFrom({
        metadata: await readAnswer('painted/2683-1803.get_metadata.json'),
        context: await readAnswer('painted/2683-1803.get_design_context.json'),
        variables: await readAnswer('painted/2683-1803.get_variable_defs.json'),
        node,
      })

    it('reads the radial gradient a background image of its own states and the linear gradient the gradient utilities state, and names the nodes whose paint it could not read rather than answering them as nodes drawn with nothing', async () => {
      const design = await paintedFrame('2683:1803')
      const glow = design.tree.byKey['2662:2035']

      expect(glow?.name).toBe('Rectangle 1896')
      expect(
        glow?.fills.map((paint) => paint.layer),
        'the whole visual idea of this section is one gradient the code states in a background image of its own, and a node this design source states a paint for is never answered as a node with no fill',
      ).toEqual(['gradient'])

      const painted = glow?.fills[0]
      if (painted?.layer !== 'gradient' || painted.kind === 'linear')
        throw new Error('the glow states no centred gradient')

      expect(painted.kind).toBe('radial')
      expect(painted.center?.x).toBeCloseTo(0, 6)
      expect(
        painted.center?.y,
        'the gradient transform the markup states puts the centre halfway down the left edge of the box the view box gives',
      ).toBeCloseTo(0.5, 6)
      expect(painted.radiusX?.x).toBeCloseTo(1, 6)
      expect(painted.radiusY?.y).toBeCloseTo(1, 6)
      expect(painted.stops.map((stop) => [stop.color.r, stop.color.g, stop.color.b, stop.color.a])).toEqual([
        [56, 189, 248, 0.1],
        [156, 222, 252, 0.55],
        [205, 239, 253, 0.775],
        [255, 255, 255, 1],
        [254, 233, 166, 0.55],
        [252, 211, 77, 0.1],
      ])
      expect(
        painted.stops.map((stop) => Math.round(stop.at)),
        'every stop the markup offsets is carried at the place it states, in the hundredths the stops of a design read from the REST API are stated in',
      ).toEqual([13, 33, 43, 54, 72, 90])
      expect(
        glow?.effects,
        'the blur over that gradient is a utility of its own, and the radius it states is the radius Figma blurs the layer by',
      ).toEqual([{layer: 'layer-blur', radius: 150}])
      expect(
        glow?.opacity,
        'this design source does write an opacity utility, so the node states the eight tenths it is drawn at rather than reading as a node with no opacity',
      ).toBe(0.8)

      const row = readStatedRows({
        tree: design.tree,
        spoken: {dialect: NO_DIALECT, resolver: ladderResolver},
      }).find((one) => one.key === glow?.key)

      expect(
        StatedRowSchema.parse(row),
        'and the row a caller reads states all three, where the run that found this read a node drawn with nothing',
      ).toMatchObject({
        kind: 'vector',
        boxW: 1152,
        boxH: 322,
        fills: [{layer: 'gradient', kind: 'radial'}],
        effects: [{layer: 'layer-blur', radius: 150}],
        opacity: 0.8,
      })

      const unclear = (design.tree.unread ?? []).find((one) => one.facts.includes('opacity'))
      const withoutAnOpacity = unclear?.how === 'unspoken' ? unclear.nodes : []

      expect(
        withoutAnOpacity,
        'the utility is written only where Figma states an opacity below full, so the nodes of this frame that carry none are named rather than read as fully opaque',
      ).toHaveLength(13)
      expect(withoutAnOpacity, 'the glow is not one of them: it states its own').not.toContain('2662:2035')

      const unshaped = (design.tree.unread ?? []).filter((one) => one.how === 'unshaped')

      expect(
        unshaped.flatMap((one) => one.nodes ?? []),
        'the arrow this design source draws with an asset of its own states none of its paint in code, so it is named here instead of answering a node drawn with nothing',
      ).toContain('I2662:2013;2570:1419')
      expect(design.tree.byKey['I2662:2013;2570:1419']?.fills).toEqual([])

      const uncoded = (design.tree.unread ?? []).find(
        (one) => one.how === 'unspoken' && one.facts.includes('fills') && one.facts.includes('stroke'),
      )

      expect(
        uncoded?.nodes,
        'the vector inside that asset is a node this design source wrote no code for at all, which is a different absence from a node it wrote code for and stated no paint in',
      ).toEqual(['I2662:2013;2570:1419;2425:4194'])
      const paintAbsences = (design.tree.unread ?? []).filter((one) => one.facts.includes('fills'))
      const couldNotBeRead = new Set(paintAbsences.flatMap((one) => one.nodes ?? []))

      expect(
        [...couldNotBeRead],
        'the only paints this answer says it could not read are the asset and the node under it, and naming a node here where the design states no fill at all would be the same defect with its sign flipped',
      ).toStrictEqual(['I2662:2013;2570:1419;2425:4194', 'I2662:2013;2570:1419'])
      expect(
        ['2662:1950', '2662:1957', '2662:1999', '2662:2000'].map((key) => ({
          key,
          fills: design.tree.byKey[key]?.fills,
          couldNotBeRead: couldNotBeRead.has(key),
        })),
        'the banner and the frames under it state no fill in a design that states none for them, and this answer keeps that apart from a paint it could not read in both directions: none of them is named here',
      ).toStrictEqual([
        {key: '2662:1950', fills: [], couldNotBeRead: false},
        {key: '2662:1957', fills: [], couldNotBeRead: false},
        {key: '2662:1999', fills: [], couldNotBeRead: false},
        {key: '2662:2000', fills: [], couldNotBeRead: false},
      ])
      expect(
        couldNotBeRead.has(glow?.key ?? ''),
        'and the glow, whose paint this reader now states, is not named here either',
      ).toBe(false)

      const rule = readMcpStyles(...readCode((await readAnswer('painted/2262-8854.get_design_context.json'))[0] ?? ''))[
        '2262:8854'
      ]
      if (rule === undefined) throw new Error('the recorded answer holds no 2262:8854')

      expect(
        readMcpFacts({styles: rule, names: {border: 'border'}, within: null}).fills,
        'a linear gradient is stated as the gradient utilities and their stop colours, and reads as the same gradient at the same angle the REST API states for this node',
      ).toEqual([
        {
          layer: 'gradient',
          kind: 'linear',
          angle: 0,
          stops: [
            {color: {r: 229, g: 231, b: 235, a: 1, token: 'border'}, at: 10},
            {color: {r: 255, g: 255, b: 255, a: 0, token: 'other-colors/white/white-0'}, at: 100},
          ],
        },
      ])
    })
  })

  describe('the design the document a Figma file answers grows', () => {
    const mixed = Symbol('mixed')
    const tint: WindowNode = {
      id: '2277:14561',
      name: 'Frame 60',
      type: 'FRAME',
      visible: true,
      clipsContent: false,
      absoluteBoundingBox: {x: 5749, y: -180, width: 564, height: 320},
      layoutMode: 'VERTICAL',
      layoutSizingHorizontal: 'FILL',
      layoutSizingVertical: 'HUG',
      paddingTop: 40,
      itemSpacing: 24,
      cornerRadius: 12,
      opacity: 1,
      constraints: {horizontal: 'MIN', vertical: 'MIN'},
      fills: [
        {
          type: 'SOLID',
          visible: true,
          opacity: 0.1,
          color: {r: 0.23137255012989044, g: 0.5098039507865906, b: 0.9647058844566345},
        },
      ],
      boundVariables: {fills: {id: 'VariableID:112:2254'}},
      children: [],
    }
    const file: WindowFigma = {
      mixed,
      getNodeById: (id) => (id === tint.id ? tint : null),
      variables: {getVariableById: () => ({name: 'Other colors/blue/blue-500-10'})},
    }

    it('reads the document the file answered, and carries a translucent fill through as the alpha the design states', () => {
      const read = FigmaNodesDocumentSchema.safeParse(readWindowDocument(file, '2277:14561'))

      if (!read.success) throw new Error(`the answer the reader itself wrote was refused: ${read.error.message}`)

      const frame = pickFrame(read.data, '2277:14561')
      if (frame === null) throw new Error('the answered document holds no frame')
      const tree = readFomTree(frame)

      expect(
        tree.root.fills,
        'the card tint is a fill at a tenth of its own opacity, which this design source carries as an alpha and names with the variable the design bound it to',
      ).toEqual([{layer: 'solid', color: {r: 59, g: 130, b: 246, a: 0.1, token: 'Other colors/blue/blue-500-10'}}])
      expect(
        {opacity: tree.root.opacity, constraints: tree.root.constraints, sizing: tree.root.sizing},
        'the three facts the desktop design source states it cannot carry are all read here, straight off the node',
      ).toEqual({opacity: 1, constraints: {horizontal: 'min', vertical: 'min'}, sizing: {h: 'fill', v: 'hug'}})
      expect(
        tree.root.reflow,
        'and a reflow rule is still null, because no Figma design source reads one: it is conciv own statement and only a design document the project names carries it',
      ).toBeNull()
    })
  })

  describe('the design source one client opens', () => {
    it('gives the design source its own endpoint, its own tool list and its own name check', () => {
      const desktop = devModeConnection(DEV_MODE_SERVER)

      expect(desktop.server).toBe('http://127.0.0.1:3845/mcp')
      expect(desktop.serves).toEqual(['get_metadata', 'get_design_context', 'get_variable_defs', 'get_screenshot'])
      expect(
        desktop.answersTo,
        'anything can hold a port on this machine, so the handshake must name Figma own Dev Mode server before a design is read from it',
      ).toBe('figma dev mode')
    })
  })
})
