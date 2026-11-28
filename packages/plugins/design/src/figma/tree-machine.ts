export * as FigmaTreeMachine from './tree-machine.js'
import {createHash} from 'node:crypto'
import type {Align, Axis, Box, ChildSize, DesignNode, Direction, NodeLayout, Paint} from '../model/design.js'
import {colorHex, flowing, readFacts, type Origin} from './facts-machine.js'
import type {FigmaBounds, FigmaNode, FigmaNodesDocument, FigmaNodesEntry, FigmaPaint} from './figma-schema.js'

const VECTORS = ['VECTOR', 'BOOLEAN_OPERATION', 'LINE', 'STAR', 'POLYGON', 'REGULAR_POLYGON']
const DRAWINGS = [...VECTORS, 'ELLIPSE', 'RECTANGLE']
const FRAMES = ['FRAME', 'COMPONENT', 'INSTANCE', 'COMPONENT_SET', 'SECTION']
const REGULAR_WEIGHT = 400
const ID_LENGTH = 12

const DIRECTIONS: Readonly<Record<string, Direction>> = {HORIZONTAL: 'row', VERTICAL: 'column', GRID: 'grid'}
const ALIGNS: Readonly<Record<string, Align>> = {MIN: 'start', CENTER: 'center', MAX: 'end', BASELINE: 'start'}
const SIZINGS: Readonly<Record<string, ChildSize>> = {FILL: 'fill', HUG: 'hug', FIXED: 'fixed'}

export type Frame = {
  readonly node: FigmaNode
  readonly entry: FigmaNodesEntry
  readonly viewport: {readonly width: number; readonly height: number}
  readonly warnings: readonly string[]
}

export type FramePick =
  | {readonly type: 'picked'; readonly frame: Frame}
  | {readonly type: 'missing'; readonly message: string}

export function pickFrame(document: FigmaNodesDocument, nodeId: string | null): FramePick {
  const frames = Object.entries(document.nodes).flatMap(([id, entry]) => (entry === null ? [] : [{id, entry}]))
  const chosen = nodeId === null ? frames[0] : frames.find((frame) => frame.id === nodeId)
  const bounds = chosen?.entry.document.absoluteBoundingBox
  if (chosen === undefined || bounds === undefined || bounds === null)
    return {type: 'missing', message: `the Figma document has no frame ${nodeId ?? ''}`.trim()}
  const node = chosen.entry.document
  const several =
    nodeId === null && frames.length > 1
      ? [`the Figma document holds ${frames.length} frames; the first, ${node.id}, is the target`]
      : []
  return {
    type: 'picked',
    frame: {
      node,
      entry: chosen.entry,
      viewport: {width: Math.round(bounds.width), height: Math.round(bounds.height)},
      warnings: [...several, ...unmappedWarnings(node)],
    },
  }
}

export function readTree(frame: FigmaNode, scale: number): DesignNode {
  const bounds = frame.absoluteBoundingBox ?? {x: 0, y: 0, width: 0, height: 0}
  const origin = {x: bounds.x, y: bounds.y, scale}
  return boxNode({node: frame, box: boxIn(bounds, origin), origin, children: childNodes(frame, origin)})
}

export function hashTree(node: DesignNode): DesignNode {
  const children = node.children.map(hashTree)
  const hash = sha256(JSON.stringify({...node, hash: '', children: children.map((child) => child.hash)}))
  return {...node, hash, children}
}

export function designId(input: {
  fileKey: string | null
  nodeId: string
  version: string
  ref: string
  root: DesignNode
}) {
  const key =
    input.fileKey === null ? `${input.ref}|${input.root.hash}` : `${input.fileKey}|${input.nodeId}|${input.version}`
  return sha256(key).slice(0, ID_LENGTH)
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

function unmappedWarnings(frame: FigmaNode): string[] {
  const unbounded = collectIds(
    frame,
    (node) => node.absoluteBoundingBox === undefined || node.absoluteBoundingBox === null,
  )
  const untyped = collectIds(frame, (node) => node.type === 'TEXT' && node.style?.fontSize === undefined)
  return [
    ...(unbounded.length === 0
      ? []
      : [
          `${unbounded.length} Figma nodes have no bounds, their children are placed under the parent: ${unbounded.join(', ')}`,
        ]),
    ...(untyped.length === 0
      ? []
      : [`${untyped.length} Figma text nodes have no font size, so no typography: ${untyped.join(', ')}`]),
  ]
}

function collectIds(node: FigmaNode, matches: (node: FigmaNode) => boolean): string[] {
  if (node.visible === false) return []
  return [...(matches(node) ? [node.id] : []), ...(node.children ?? []).flatMap((child) => collectIds(child, matches))]
}

function designNodes(node: FigmaNode, origin: Origin): DesignNode[] {
  if (node.visible === false) return []
  const bounds = node.absoluteBoundingBox
  if (bounds === undefined || bounds === null) return childNodes(node, origin)
  const box = boxIn(bounds, origin)
  if (node.type === 'TEXT') return [textNode(node, box, origin)]
  if (collapses(node) && !solidFilled(node)) return [imageNode(node, box, origin, cropped(node))]
  const children = childNodes(node, origin)
  if (imageFilled(node) && children.length === 0) return [imageNode(node, box, origin, false)]
  return [boxNode({node, box, origin, children})]
}

function imageNode(node: FigmaNode, box: Box, origin: Origin, crop: boolean): DesignNode {
  const figma = readFacts({node, origin, marks: {image: true, crop, stack: false}})
  return {id: node.id, box, hash: '', figma, kind: {type: 'image', holds: 0}, children: []}
}

function childNodes(node: FigmaNode, origin: Origin): DesignNode[] {
  const built = (node.children ?? []).flatMap((child) =>
    designNodes(child, origin).map((design) => ({design, figma: child})),
  )
  if (!flowing(node)) return built.map((entry) => entry.design)
  const flowingChildren = built.filter((entry) => entry.figma.layoutPositioning !== 'ABSOLUTE')
  return built.map((entry) => {
    const index = flowingChildren.indexOf(entry)
    if (index === -1) return entry.design
    const size = childSize(entry.figma, node.layoutMode === 'VERTICAL')
    return {...entry.design, layout: {...entry.design.layout, size, index: index + 1}}
  })
}

function childSize(figma: FigmaNode, vertical: boolean): ChildSize {
  const mode = vertical ? figma.layoutSizingVertical : figma.layoutSizingHorizontal
  return SIZINGS[mode ?? ''] ?? (figma.layoutGrow === 1 ? 'fill' : 'fixed')
}

function boxIn(bounds: FigmaBounds, origin: Origin): Box {
  return {
    x: Math.round((bounds.x - origin.x) * origin.scale),
    y: Math.round((bounds.y - origin.y) * origin.scale),
    w: Math.round(bounds.width * origin.scale),
    h: Math.round(bounds.height * origin.scale),
  }
}

function textNode(node: FigmaNode, box: Box, origin: Origin): DesignNode {
  const size = node.style?.fontSize
  return {
    id: node.id,
    box,
    hash: '',
    figma: readFacts({node, origin, marks: {image: false, crop: false, stack: false}}),
    kind: {
      type: 'text',
      text: node.characters ?? '',
      ...(size === undefined
        ? {}
        : {
            typography: {
              size: size * origin.scale,
              lineHeight: (node.style?.lineHeightPx ?? size) * origin.scale,
              weight: node.style?.fontWeight ?? REGULAR_WEIGHT,
              family: node.style?.fontFamily ?? null,
            },
          }),
    },
    children: [],
  }
}

function boxNode(input: {node: FigmaNode; box: Box; origin: Origin; children: DesignNode[]}): DesignNode {
  const {node, box, origin, children} = input
  const paint = readPaint(node.fills ?? [])
  const stack = children.length > 0 && backgroundRef(node) !== null
  const stroke = (node.strokes ?? []).findLast((candidate) => candidate.type === 'SOLID' && candidate.visible !== false)
  const layout = autoLayout(node, origin.scale)
  return {
    id: node.id,
    box,
    hash: '',
    figma: readFacts({node, origin, marks: {image: imageFilled(node) || stack, crop: false, stack}}),
    kind: {
      type: 'box',
      ...(paint === null ? {} : {paint}),
      border:
        stroke?.color === undefined
          ? null
          : {width: (node.strokeWeight ?? 1) * origin.scale, color: colorHex(stroke.color)},
      radius:
        node.type === 'ELLIPSE'
          ? Math.min(box.w, box.h) / 2
          : (node.cornerRadius ?? node.rectangleCornerRadii?.[0] ?? 0) * origin.scale,
    },
    ...(layout === null ? {} : {layout}),
    children,
  }
}

function autoLayout(node: FigmaNode, scale: number): NodeLayout | null {
  const direction = DIRECTIONS[node.layoutMode ?? '']
  if (direction === undefined) return null
  const px = (value: number | undefined): number => Math.round((value ?? 0) * scale)
  return {
    direction,
    gap: {px: px(node.itemSpacing), uniform: true},
    align: ALIGNS[node.counterAxisAlignItems ?? ''] ?? 'start',
    wrap: node.layoutWrap === 'WRAP',
    padding: {
      top: px(node.paddingTop),
      right: px(node.paddingRight),
      bottom: px(node.paddingBottom),
      left: px(node.paddingLeft),
    },
    runs: [],
  }
}

function visibleChildren(node: FigmaNode): FigmaNode[] {
  return (node.children ?? []).filter((child) => child.visible !== false)
}

function collapses(node: FigmaNode): boolean {
  if (VECTORS.includes(node.type)) return true
  return (
    visibleChildren(node).length > 0 &&
    !hasBelow(node, (each) => each.type === 'TEXT') &&
    !hasBelow(node, flowing) &&
    !FRAMES.includes(node.type) &&
    holdsDrawing(node)
  )
}

function holdsDrawing(node: FigmaNode): boolean {
  return DRAWINGS.includes(node.type) || imageFilled(node) || visibleChildren(node).some(holdsDrawing)
}

function hasBelow(node: FigmaNode, matches: (node: FigmaNode) => boolean): boolean {
  return matches(node) || visibleChildren(node).some((child) => hasBelow(child, matches))
}

function cropped(node: FigmaNode): boolean {
  const own = node.absoluteBoundingBox
  if (own === undefined || own === null) return false
  return visibleChildren(node).some((child) => {
    const bounds = child.absoluteBoundingBox
    if (!imageFilled(child) || VECTORS.includes(child.type) || bounds === undefined || bounds === null) return false
    return bounds.width > own.width + 1 || bounds.height > own.height + 1
  })
}

function visibleFills(node: FigmaNode): FigmaPaint[] {
  return (node.fills ?? []).filter((paint) => paint.visible !== false)
}

export function imageFilled(node: FigmaNode): boolean {
  const fills = visibleFills(node)
  return fills.some((paint) => paint.type === 'IMAGE') && !fills.some((paint) => paint.type === 'SOLID')
}

function backgroundRef(node: FigmaNode): string | null {
  return visibleFills(node).find((paint) => paint.type === 'IMAGE')?.imageRef ?? null
}

function solidFilled(node: FigmaNode): boolean {
  return visibleFills(node).some((paint) => paint.type === 'SOLID')
}

function readPaint(fills: readonly FigmaPaint[]): Paint | null {
  const fill = fills.findLast(
    (paint) => paint.visible !== false && (paint.type === 'SOLID' || paint.type === 'GRADIENT_LINEAR'),
  )
  if (fill === undefined) return null
  if (fill.type === 'SOLID') return fill.color === undefined ? null : {background: colorHex(fill.color)}
  const first = fill.gradientStops?.[0]
  const last = fill.gradientStops?.at(-1)
  if (first === undefined || last === undefined) return null
  const from = colorHex(first.color)
  return {background: from, gradient: {from, to: colorHex(last.color), axis: gradientAxis(fill)}}
}

function gradientAxis(fill: FigmaPaint): Axis {
  const [start, end] = fill.gradientHandlePositions ?? []
  if (start === undefined || end === undefined) return 'vertical'
  return Math.abs(end.x - start.x) > Math.abs(end.y - start.y) ? 'horizontal' : 'vertical'
}
