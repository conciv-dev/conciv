import type {LiveRects} from './live-page.js'
import type {Anchor, Box, OverlayLayer, OverlayNode} from './overlay-rpc.js'

export type Placement = {readonly scale: number; readonly dx: number; readonly dy: number}

export type Drawn = {
  readonly id: string
  readonly layer: OverlayLayer
  readonly key: string
  readonly name: string | null
  readonly box: Box
  readonly ghost: boolean
  readonly node: OverlayNode
}

export type Unplaced =
  | 'the page holds no element at the key this node names'
  | 'this node names no page element to carry its box'
  | 'the design states no box at this node'
  | 'no paired element anchors the design in the page, so the design boxes cannot be placed'

export type Missing = {readonly layer: OverlayLayer; readonly why: Unplaced; readonly nodes: number}

export type DrawInput = {
  readonly nodes: readonly OverlayNode[]
  readonly layers: Readonly<Record<OverlayLayer, boolean>>
  readonly rects: LiveRects
  readonly placement: Placement | null
}

export type DrawOutput = {
  readonly drawn: readonly Drawn[]
  readonly missing: readonly Missing[]
  readonly components: ReadonlyMap<string, number>
}

const NONE = 0

const ONCE = 1

const GONE: Unplaced = 'the page holds no element at the key this node names'

const UNNAMED: Unplaced = 'this node names no page element to carry its box'

const UNSTATED: Unplaced = 'the design states no box at this node'

const UNANCHORED: Unplaced = 'no paired element anchors the design in the page, so the design boxes cannot be placed'

export const readPlacement = (input: {readonly anchor: Anchor; readonly rect: Box}): Placement | null => {
  const {anchor, rect} = input
  if (anchor.fomBox.w <= NONE || rect.w <= NONE) return null
  const scale = rect.w / anchor.fomBox.w
  return {scale, dx: rect.x - anchor.fomBox.x * scale, dy: rect.y - anchor.fomBox.y * scale}
}

const placed = (box: Box, placement: Placement): Box => ({
  x: placement.dx + box.x * placement.scale,
  y: placement.dy + box.y * placement.scale,
  w: box.w * placement.scale,
  h: box.h * placement.scale,
})

const area = (box: Box): number => box.w * box.h

type Boxed = {readonly box: Box} | {readonly why: Unplaced}

const readDrawnBox = (input: {
  readonly node: OverlayNode
  readonly rects: LiveRects
  readonly placement: Placement | null
}): Boxed => {
  const {node, placement} = input
  if (node.layer === 'fom') {
    if (node.stated === null) return {why: UNSTATED}
    if (placement === null) return {why: UNANCHORED}
    return {box: placed(node.stated, placement)}
  }
  if (node.drawnAt === null) return {why: UNNAMED}
  const rect = input.rects.get(node.drawnAt)
  return rect === undefined ? {why: GONE} : {box: rect}
}

const countMissing = (counted: Map<string, Missing>, layer: OverlayLayer, why: Unplaced): void => {
  const at = `${layer}:${why}`
  const held = counted.get(at)
  counted.set(at, {layer, why, nodes: (held?.nodes ?? NONE) + ONCE})
}

export const overlayDrawn = (input: DrawInput): DrawOutput => {
  const drawn: Drawn[] = []
  const missing = new Map<string, Missing>()
  const components = new Map<string, number>()
  for (const node of input.nodes) {
    if (!input.layers[node.layer]) continue
    const authored = node.layer === 'com' ? (node.sourceKey ?? node.name) : null
    if (authored !== null) components.set(authored, (components.get(authored) ?? NONE) + ONCE)
    const boxed = readDrawnBox({node, rects: input.rects, placement: input.placement})
    if ('why' in boxed) {
      countMissing(missing, node.layer, boxed.why)
      continue
    }
    drawn.push({
      id: `${node.layer}:${node.key}`,
      layer: node.layer,
      key: node.key,
      name: node.name,
      box: boxed.box,
      ghost: node.layer === 'fom' && node.pairedTo === null,
      node,
    })
  }
  return {
    drawn: drawn.toSorted((one, other) => area(other.box) - area(one.box)),
    missing: [...missing.values()],
    components,
  }
}

const CARD_GAP = 8

const CARD_EDGE = 8

export const cardAt = (input: {
  readonly box: Box
  readonly card: {readonly w: number; readonly h: number}
  readonly view: {readonly w: number; readonly h: number}
}): {readonly x: number; readonly y: number} => {
  const {box, card, view} = input
  const below = box.y + box.h + CARD_GAP
  const above = box.y - card.h - CARD_GAP
  const y = below + card.h + CARD_EDGE <= view.h ? below : Math.max(CARD_EDGE, above)
  const x = Math.min(Math.max(CARD_EDGE, box.x), Math.max(CARD_EDGE, view.w - card.w - CARD_EDGE))
  return {x, y}
}
