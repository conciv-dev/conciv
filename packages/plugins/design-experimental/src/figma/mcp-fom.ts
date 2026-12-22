import {mintFingerprint} from '../model/fingerprint.js'
import type {Box} from '../model/geometry.js'
import type {FomEffect, FomNode} from '../model/nodes.js'
import {keepUnread, type Tree, type Unread, type UnreadFact} from '../model/tree.js'
import type {McpStyles} from './mcp-context.js'
import {readMcpFacts} from './mcp-facts.js'
import type {McpShape} from './mcp-metadata.js'
import {FIGMA_DESKTOP_DOOR, type McpTool} from './mcp-server.js'

export type McpAbsence = {
  readonly nodes: number
  readonly withoutStyles: number
  readonly textWithoutContent: number
}

export type McpDesign = {readonly tree: Tree<FomNode>; readonly absence: McpAbsence}

const CONTEXT_CALL: McpTool = 'get_design_context'

const UNCARRIED_FACTS: readonly UnreadFact[] = ['stroke', 'effects', 'opacity', 'reflow', 'sizing', 'constraints']

const UNCARRIED =
  'get_design_context states the open document as class names on a React tree, and no stroke, effect, opacity, reflow, growth or constraint anchor is carried out of them, so this door states none of those however fully it answered; the REST API reads all six'

const uncarriedByTheDesktopDoor = (): Unread => ({
  facts: [...UNCARRIED_FACTS],
  how: 'uncarried',
  door: FIGMA_DESKTOP_DOOR,
  call: CONTEXT_CALL,
  reason: UNCARRIED,
})

const NONE = 0

const VARIANT = /^(?<name>[^=]+)=(?<value>.*)$/u

const EMPTY: McpStyles = {classes: [], text: null}

const NO_EFFECTS: readonly FomEffect[] = []

const readVariants = (name: string): Readonly<Record<string, string>> => {
  const parts = name.split(',').map((part) => part.trim())
  const pairs = parts.flatMap((part) => {
    const found = VARIANT.exec(part)?.groups
    return found === undefined ? [] : [[found.name?.trim() ?? '', found.value?.trim() ?? ''] as const]
  })
  return pairs.length === parts.length ? Object.fromEntries(pairs) : {}
}

const placed = (box: Box, parent: Box): Box => ({x: parent.x + box.x, y: parent.y + box.y, w: box.w, h: box.h})

type Tally = {nodes: number; withoutStyles: number; textWithoutContent: number}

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
  if (shape.kind === 'text' && facts.text === null) growth.tally.textWithoutContent += 1
  const content = {
    name: shape.name,
    kind: shape.kind,
    box: {x: absolute.x - growth.origin.x, y: absolute.y - growth.origin.y, w: absolute.w, h: absolute.h},
    clips: held === undefined ? null : facts.clips,
    radius: facts.radius,
    text: facts.text,
    fills: facts.fills,
    stroke: null,
    effects: NO_EFFECTS,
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
  const tally: Tally = {nodes: NONE, withoutStyles: NONE, textWithoutContent: NONE}
  const root = grown(shape, {x: NONE, y: NONE, w: NONE, h: NONE}, {styles, names, origin: shape.box, byKey, tally})
  return {tree: keepUnread({root, byKey}, [uncarriedByTheDesktopDoor()]), absence: {...tally}}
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
