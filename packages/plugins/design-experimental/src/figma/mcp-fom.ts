import {mintFingerprint} from '../model/fingerprint.js'
import type {Box} from '../model/geometry.js'
import type {FomNode} from '../model/nodes.js'
import {keepUnread, type Tree, type Unread, type UnreadFact} from '../model/tree.js'
import type {McpStyles} from './mcp-context.js'
import {readMcpFacts} from './mcp-facts.js'
import type {McpShape} from './mcp-metadata.js'
import {FIGMA_DESKTOP_DOOR, type McpTool} from './mcp-server.js'

export type McpAbsence = {
  readonly nodes: number
  readonly withoutStyles: number
  readonly textNodes: number
  readonly textWithoutContent: number
}

export type McpDesign = {readonly tree: Tree<FomNode>; readonly absence: McpAbsence}

const CONTEXT_CALL: McpTool = 'get_design_context'

const UNEXPRESSED_FACTS: readonly UnreadFact[] = ['opacity', 'reflow', 'constraints']

const WITHHELD_FACTS: readonly UnreadFact[] = ['sizing']

const UNEXPRESSED =
  'get_design_context states the open document as class names on a React tree, and it writes no utility anywhere in that tree for an opacity, a reflow rule or a constraint anchor, so this door reads none of the three; the REST API reads all three'

const WITHHELD =
  'get_design_context does state a growth word for every node it writes classes for, and the re-layout that reading it turns on is now measured: at the width a design was drawn at it places every node back where it was drawn, and away from that width a design states nothing unless it states a reflow rule, which this door never reads. What the growth is left unread for is the grade: stating it reports a fixed width the page departs from, and the judgement cannot yet tell those findings from the colour findings at the same nodes, while a 16px node still pairs to a 279px row. So this is a fact this door could state and does not, which is not a design that states no growth; the REST API reads it. It is read on the day the judgement can tell a fixed width the page departs from apart from the colour departure at the same node, and a design node of 16px no longer pairs to a page row of 279px; until then the growth is withheld rather than untrusted, and what withholds it is the judgement rather than the fact'

const uncarriedByTheDesktopDoor = (): readonly Unread[] => [
  {
    facts: [...UNEXPRESSED_FACTS],
    how: 'uncarried',
    door: FIGMA_DESKTOP_DOOR,
    call: CONTEXT_CALL,
    reason: UNEXPRESSED,
  },
  {
    facts: [...WITHHELD_FACTS],
    how: 'uncarried',
    door: FIGMA_DESKTOP_DOOR,
    call: CONTEXT_CALL,
    reason: WITHHELD,
  },
]

const UNSPOKEN_FACTS: readonly UnreadFact[] = ['text']

const unspokenByTheDesktopDoor = (input: {readonly nodes: readonly string[]; readonly of: number}): Unread => ({
  facts: [...UNSPOKEN_FACTS],
  how: 'unspoken',
  door: FIGMA_DESKTOP_DOOR,
  call: CONTEXT_CALL,
  nodes: [...input.nodes],
  reason: `get_design_context wrote class names for ${String(input.of)} text nodes of this design and the words of ${String(input.nodes.length)} of them nowhere a reader of its code can see, so those nodes state what their type is and not what it says; the REST API reads the words of every one`,
})

const NONE = 0

const VARIANT = /^(?<name>[^=]+)=(?<value>.*)$/u

const EMPTY: McpStyles = {classes: [], text: null}

const readVariants = (name: string): Readonly<Record<string, string>> => {
  const parts = name.split(',').map((part) => part.trim())
  const pairs = parts.flatMap((part) => {
    const found = VARIANT.exec(part)?.groups
    return found === undefined ? [] : [[found.name?.trim() ?? '', found.value?.trim() ?? ''] as const]
  })
  return pairs.length === parts.length ? Object.fromEntries(pairs) : {}
}

const placed = (box: Box, parent: Box): Box => ({x: parent.x + box.x, y: parent.y + box.y, w: box.w, h: box.h})

type Tally = {nodes: number; withoutStyles: number; textNodes: number; textWithoutContent: string[]}

type Growth = {
  readonly styles: Readonly<Record<string, McpStyles>>
  readonly names: Readonly<Record<string, string>>
  readonly origin: Box
  readonly byKey: Record<string, FomNode>
  readonly tally: Tally
}

const grown = (shape: McpShape, parent: Box, growth: Growth): FomNode => {
  const absolute = placed(shape.box, parent)
  const held = growth.styles[shape.id]
  const facts = readMcpFacts(held ?? EMPTY, growth.names)
  growth.tally.nodes += 1
  if (held === undefined) growth.tally.withoutStyles += 1
  if (shape.kind === 'text') growth.tally.textNodes += 1
  if (shape.kind === 'text' && (facts.text === null || facts.text.content === null))
    growth.tally.textWithoutContent.push(shape.id)
  const content = {
    name: shape.name,
    kind: shape.kind,
    box: {x: absolute.x - growth.origin.x, y: absolute.y - growth.origin.y, w: absolute.w, h: absolute.h},
    clips: held === undefined ? null : facts.clips,
    radius: facts.radius,
    text: facts.text,
    fills: facts.fills,
    stroke: facts.stroke,
    effects: facts.effects,
    opacity: null,
    autoLayout: facts.autoLayout,
    reflow: null,
    sizing: null,
    constraints: null,
    variables: facts.variables,
    variants: readVariants(shape.name),
  }
  const built: FomNode = {
    key: shape.id,
    fingerprint: mintFingerprint(content),
    ...content,
    children: shape.children.map((child) => grown(child, absolute, growth)),
  }
  growth.byKey[built.key] = built
  return built
}

export const readMcpDesign = (
  shape: McpShape,
  styles: Readonly<Record<string, McpStyles>>,
  names: Readonly<Record<string, string>>,
): McpDesign => {
  const byKey: Record<string, FomNode> = {}
  const tally: Tally = {nodes: NONE, withoutStyles: NONE, textNodes: NONE, textWithoutContent: []}
  const root = grown(shape, {x: NONE, y: NONE, w: NONE, h: NONE}, {styles, names, origin: shape.box, byKey, tally})
  const answered = Object.keys(styles).length > NONE
  const unspoken =
    answered && tally.textWithoutContent.length > NONE
      ? [unspokenByTheDesktopDoor({nodes: tally.textWithoutContent, of: tally.textNodes})]
      : []
  return {
    tree: keepUnread({root, byKey}, [...uncarriedByTheDesktopDoor(), ...unspoken]),
    absence: {...tally, textWithoutContent: tally.textWithoutContent.length},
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

export const pickShape = (shapes: readonly McpShape[], node: string): McpShape | null =>
  foundIn(shapes, node) ?? shapes[0] ?? null
