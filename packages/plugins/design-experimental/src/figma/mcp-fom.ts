import {readMcpFacts} from './mcp-facts.js'
import type {McpStyles} from './mcp-context.js'
import type {McpShape} from './mcp-metadata.js'
import {CONTEXT_CALL, DEFS_CALL, METADATA_CALL} from './mcp-code.js'
import {type Axis, type Box, drawnCorners} from '../model/geometry.js'
import {type FomNode, mintFomIdentity, readClipping, type StatedFacts} from '../model/nodes.js'
import {keepUnreached, keepUnread, type Tree, type Unreached, type Unread, type UnreadFact} from '../model/tree.js'

export type McpAbsence = {
  readonly nodes: number
  readonly withoutStyles: number
  readonly textNodes: number
  readonly textWithoutContent: number
  readonly withoutSizing: number
}

export type McpDesign = {readonly tree: Tree<FomNode>; readonly absence: McpAbsence}

const UNEXPRESSED_FACTS: readonly UnreadFact[] = ['reflow', 'constraints', 'ink']

const UNEXPRESSED =
  'get_design_context states the design as class names on a React tree, and it writes no utility anywhere in that tree for a reflow rule or a constraint anchor, so this design source reads neither, and it states no render box either, so a node of this design says which box it is laid out in and never which box its ink covers, which is the box Figma would export it at; the REST API and the Figma MCP read the constraint anchor and the render box, and no Figma design source states a reflow rule at all — that statement is conciv’s own and only a design document the project names carries it'

const OPACITY_FACTS: readonly UnreadFact[] = ['opacity']

const unspokenOpacity = (input: {
  readonly nodes: readonly string[]
  readonly of: number
  readonly designSource: string
}): Unread => ({
  facts: [...OPACITY_FACTS],
  how: 'unspoken',
  designSource: input.designSource,
  call: CONTEXT_CALL,
  nodes: [...input.nodes],
  reason: `get_design_context writes an opacity utility on the nodes Figma states one below full for and none at all on the rest, so a node with no such utility states no opacity here rather than stating a full one; it wrote one for ${String(input.of - input.nodes.length)} of the ${String(input.of)} nodes of this design and none for the other ${String(input.nodes.length)}, and the REST API states an opacity for every node`,
})

const UNNAMED_FACTS: readonly UnreadFact[] = ['tokens']

const UNNAMED =
  'this design source names what the design binds, because get_design_context writes the variable into the class as var(--name,fallback) and get_variable_defs spells that name, but it names nothing else about it: the defs table is a flat name-to-value list for the whole region with no collection, no scope and no owning node, and a style is in that same table under its own name with no node to attach it to, so a node of this design states which variable names a property and never which collection it comes from, which scope it is for, or which style it was given; the Figma editor in a browser reads a variable collection, its scopes and its alias chain, and the REST API reads the style a node was given, as does the Figma MCP, which runs that same reader inside the file and follows the alias chain with it'

const uncarriedByACodeDesignSource = (designSource: string): readonly Unread[] => [
  {facts: [...UNEXPRESSED_FACTS], how: 'uncarried', designSource, call: CONTEXT_CALL, reason: UNEXPRESSED},
  {facts: [...UNNAMED_FACTS], how: 'uncarried', designSource, call: DEFS_CALL, reason: UNNAMED},
]

const SIZING_FACTS: readonly UnreadFact[] = ['sizing']

const UNSIZED =
  'get_design_context states a growth word only on the nodes it writes a sizing class for, and it writes none on a node whose growth Figma left at the default, so those nodes state what they were drawn at and not how they arrive at it; the REST API reads layoutSizingHorizontal and layoutSizingVertical for every node'

const unspokenGrowth = (input: {
  readonly nodes: readonly string[]
  readonly of: number
  readonly designSource: string
}): Unread => ({
  facts: [...SIZING_FACTS],
  how: 'unspoken',
  designSource: input.designSource,
  call: CONTEXT_CALL,
  nodes: [...input.nodes],
  reason: `${UNSIZED}; it wrote one for ${String(input.of - input.nodes.length)} of the ${String(input.of)} nodes of this design and none for the other ${String(input.nodes.length)}`,
})

const PAINTS: UnreadFact = 'fills'

const PAINT_FACTS: readonly UnreadFact[] = [PAINTS]

const A_PAINT_IN_A_SHAPE_THIS_READER_DOES_NOT_READ = 'a paint the code states in a form this reader does not read'

const UNEXPRESSED_PAINT =
  'get_design_context states a paint at these nodes — in a bg utility, in the gradient utilities, or in a backgroundImage of its own — in a form this reader does not read as a paint: it reads a solid stated as a hex, as an rgb or rgba function or as a colour keyword, the linear gradient the from, via and to utilities state, and the radial gradient a backgroundImage data URI states, and it names every other form here rather than answering a node with no fill at all; the REST API and the Figma MCP read the paints themselves, off the node'

const unexpressedPaint = (input: {readonly nodes: readonly string[]; readonly designSource: string}): Unread => ({
  facts: [...PAINT_FACTS],
  how: 'unshaped',
  shape: A_PAINT_IN_A_SHAPE_THIS_READER_DOES_NOT_READ,
  designSource: input.designSource,
  call: CONTEXT_CALL,
  nodes: [...input.nodes],
  reason: UNEXPRESSED_PAINT,
})

const AN_ASSET_DRAWN_IN_AN_IMAGE_ELEMENT = 'an img or svg element holding an exported asset'

const PAINTED_BY_AN_ASSET =
  'get_design_context draws these nodes with an exported asset of their own rather than stating what they are painted with, so a node this design source draws as artwork states none of its own paint here; design_query with from: "drawn" obtains that asset, and the REST API and the Figma MCP state the paints Figma rendered it from'

const paintedByAnAsset = (input: {readonly nodes: readonly string[]; readonly designSource: string}): Unread => ({
  facts: [...PAINT_FACTS],
  how: 'unshaped',
  shape: AN_ASSET_DRAWN_IN_AN_IMAGE_ELEMENT,
  designSource: input.designSource,
  call: CONTEXT_CALL,
  nodes: [...input.nodes],
  reason: PAINTED_BY_AN_ASSET,
})

const UNCODED_FACTS: readonly UnreadFact[] = ['fills', 'stroke', 'effects', 'clips', 'autoLayout', 'sizing', 'text']

const uncoded = (input: {
  readonly nodes: readonly string[]
  readonly of: number
  readonly designSource: string
}): Unread => ({
  facts: [...UNCODED_FACTS],
  how: 'unspoken',
  designSource: input.designSource,
  call: CONTEXT_CALL,
  nodes: [...input.nodes],
  reason: `get_design_context wrote code for ${String(input.of - input.nodes.length)} of the ${String(input.of)} nodes of this design and none at all for the other ${String(input.nodes.length)}, which are the nodes it draws inside an element of their parent rather than as elements of their own, so each of those states its name, its kind and its box and nothing it is drawn with; the REST API and the Figma MCP state every node of the design in its own right`,
})

const UNSPOKEN_FACTS: readonly UnreadFact[] = ['text']

const unspokenByACodeDesignSource = (input: {
  readonly nodes: readonly string[]
  readonly of: number
  readonly designSource: string
}): Unread => ({
  facts: [...UNSPOKEN_FACTS],
  how: 'unspoken',
  designSource: input.designSource,
  call: CONTEXT_CALL,
  nodes: [...input.nodes],
  reason: `get_design_context wrote class names for ${String(input.of)} text nodes of this design and the words of ${String(input.nodes.length)} of them nowhere a reader of its code can see, so those nodes state what their type is and not what it says; the REST API reads the words of every one`,
})

const NONE = 0

const VARIANT = /^(?<name>[^=]+)=(?<value>.*)$/u

const EMPTY: McpStyles = {classes: [], text: null, backgroundImage: null, draws: false}

const A_NODE_THIS_DESIGN_SOURCE_WROTE_NO_CODE_FOR = undefined

const readVariants = (name: string): Readonly<Record<string, string>> => {
  const parts = name.split(',').map((part) => part.trim())
  const pairs = parts.flatMap((part) => {
    const found = VARIANT.exec(part)?.groups
    return found === undefined ? [] : [[found.name?.trim() ?? '', found.value?.trim() ?? ''] as const]
  })
  return pairs.length === parts.length ? Object.fromEntries(pairs) : {}
}

const placed = (box: Box, parent: Box): Box => ({x: parent.x + box.x, y: parent.y + box.y, w: box.w, h: box.h})

type Tally = {
  nodes: number
  withoutStyles: string[]
  textNodes: number
  textWithoutContent: string[]
  withoutSizing: string[]
  withoutOpacity: string[]
  unexpressedPaint: string[]
  paintedByAnAsset: string[]
}

const A_DESIGN_SOURCE_THAT_WRITES_CODE_STATES_NO_RENDER_BOX = null

type Within = {readonly box: Box; readonly axis: Axis | null; readonly growth: Growth}

type Growth = {
  readonly styles: Readonly<Record<string, McpStyles>>
  readonly names: Readonly<Record<string, string>>
  readonly origin: Box
  readonly byKey: Record<string, FomNode>
  readonly tally: Tally
}

const grown = (shape: McpShape, within: Within): FomNode => {
  const growth = within.growth
  const absolute = placed(shape.box, within.box)
  const held = growth.styles[shape.id]
  const facts = readMcpFacts({styles: held ?? EMPTY, names: growth.names, within: within.axis})
  growth.tally.nodes += 1
  if (held === undefined) growth.tally.withoutStyles.push(shape.id)
  if (shape.kind === 'text') growth.tally.textNodes += 1
  if (shape.kind === 'text' && (facts.text === null || facts.text.content === null))
    growth.tally.textWithoutContent.push(shape.id)
  if (facts.sizing === null) growth.tally.withoutSizing.push(shape.id)
  if (facts.opacity === null) growth.tally.withoutOpacity.push(shape.id)
  if (facts.unexpressed.includes(PAINTS)) growth.tally.unexpressedPaint.push(shape.id)
  if (facts.fills.length === NONE && facts.unexpressed.length === NONE && (held?.draws ?? false))
    growth.tally.paintedByAnAsset.push(shape.id)
  const stated: StatedFacts = {
    name: shape.name,
    kind: shape.kind,
    clips: readClipping(shape.kind, held === undefined ? A_NODE_THIS_DESIGN_SOURCE_WROTE_NO_CODE_FOR : facts.clips),
    radius: drawnCorners(facts.radius, absolute),
    text: facts.text,
    fills: facts.fills,
    stroke: facts.stroke,
    effects: facts.effects,
    opacity: facts.opacity,
    autoLayout: facts.autoLayout,
    reflow: null,
    sizing: facts.sizing,
    constraints: null,
    variables: facts.variables,
    variants: readVariants(shape.name),
  }
  const built: FomNode = {
    key: shape.id,
    fingerprint: mintFomIdentity(stated),
    ...stated,
    box: {x: absolute.x - growth.origin.x, y: absolute.y - growth.origin.y, w: absolute.w, h: absolute.h},
    ink: A_DESIGN_SOURCE_THAT_WRITES_CODE_STATES_NO_RENDER_BOX,
    children: shape.children.map((child) =>
      grown(child, {box: absolute, axis: facts.autoLayout?.axis ?? null, growth}),
    ),
  }
  growth.byKey[built.key] = built
  return built
}

const ONE_NODE = 1

const NO_AREA = 0

const holdsSomethingWithAnArea = (node: FomNode): boolean =>
  node.children.some((child) => (child.box.w > NO_AREA && child.box.h > NO_AREA) || holdsSomethingWithAnArea(child))

const sayItStatesNothingInsideIt = (root: FomNode, nodes: number): string =>
  `this design states ${String(nodes)} ${nodes === ONE_NODE ? 'node' : 'nodes'} and nothing inside ${root.key} with an area of its own, so there is nothing under it for a page to be paired against and a check of it answers no departure however that page is built, which is the same answer it gives a page that is right: ${METADATA_CALL} states a node self-closing when it is answered above that node, as it is at the page a frame sits on, and when Figma holds the parts of that node behind an instance, and an answer of either shape carries the id, the name and the box of ${root.key} and no part of what it holds, so what was read here is one node and not the ${String(root.box.w)} by ${String(root.box.h)} region it names; ${METADATA_CALL} answered at ${root.key} itself is what states the parts, and until it does this design is evidence about that one node alone`

const statesNothingInsideIt = (input: {
  readonly root: FomNode
  readonly nodes: number
  readonly designSource: string
}): readonly Unreached[] =>
  holdsSomethingWithAnArea(input.root)
    ? []
    : [{designSource: input.designSource, reason: sayItStatesNothingInsideIt(input.root, input.nodes)}]

export const readMcpDesign = (
  shape: McpShape,
  styles: Readonly<Record<string, McpStyles>>,
  names: Readonly<Record<string, string>>,
  designSource: string,
): McpDesign => {
  const byKey: Record<string, FomNode> = {}
  const tally: Tally = {
    nodes: NONE,
    withoutStyles: [],
    textNodes: NONE,
    textWithoutContent: [],
    withoutSizing: [],
    withoutOpacity: [],
    unexpressedPaint: [],
    paintedByAnAsset: [],
  }
  const root = grown(shape, {
    box: {x: NONE, y: NONE, w: NONE, h: NONE},
    axis: null,
    growth: {styles, names, origin: shape.box, byKey, tally},
  })
  const answered = Object.keys(styles).length > NONE
  const unspoken =
    answered && tally.textWithoutContent.length > NONE
      ? [unspokenByACodeDesignSource({nodes: tally.textWithoutContent, of: tally.textNodes, designSource})]
      : []
  const unsized =
    answered && tally.withoutSizing.length > NONE
      ? [unspokenGrowth({nodes: tally.withoutSizing, of: tally.nodes, designSource})]
      : []
  const unclear =
    answered && tally.withoutOpacity.length > NONE
      ? [unspokenOpacity({nodes: tally.withoutOpacity, of: tally.nodes, designSource})]
      : []
  const uncarriedByTheCode =
    answered && tally.withoutStyles.length > NONE
      ? [uncoded({nodes: tally.withoutStyles, of: tally.nodes, designSource})]
      : []
  const unpainted = [
    ...(tally.unexpressedPaint.length > NONE ? [unexpressedPaint({nodes: tally.unexpressedPaint, designSource})] : []),
    ...(tally.paintedByAnAsset.length > NONE ? [paintedByAnAsset({nodes: tally.paintedByAnAsset, designSource})] : []),
  ]
  return {
    tree: keepUnreached(
      keepUnread({root, byKey}, [
        ...uncarriedByACodeDesignSource(designSource),
        ...unspoken,
        ...unsized,
        ...unclear,
        ...uncarriedByTheCode,
        ...unpainted,
      ]),
      statesNothingInsideIt({root, nodes: tally.nodes, designSource}),
    ),
    absence: {
      nodes: tally.nodes,
      textNodes: tally.textNodes,
      withoutStyles: tally.withoutStyles.length,
      textWithoutContent: tally.textWithoutContent.length,
      withoutSizing: tally.withoutSizing.length,
    },
  }
}

const foundIn = (shapes: readonly McpShape[], node: string): McpShape | null => {
  for (const shape of shapes) {
    if (shape.id === node) return shape
    const found = foundIn(shape.children, node)
    if (found !== null) return found
  }
  return null
}

const NAMES_THE_OPEN_DOCUMENT: readonly string[] = ['', '0:0']

export const namesTheOpenDocument = (node: string): boolean => NAMES_THE_OPEN_DOCUMENT.includes(node)

export const pickShape = (shapes: readonly McpShape[], node: string): McpShape | null =>
  namesTheOpenDocument(node) ? (shapes[0] ?? null) : foundIn(shapes, node)
