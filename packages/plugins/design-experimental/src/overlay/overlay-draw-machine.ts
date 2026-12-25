import {placeBox, readPlacing, votedPlacing, type Paired, type Placed, type Placing} from '../pairing/geometry.js'
import type {LiveRects} from './live-page.js'
import type {Anchor, Box, OverlayLayer, OverlayNode} from './overlay-rpc.js'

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
  readonly placing: Placing | null
}

export type DrawOutput = {
  readonly drawn: readonly Drawn[]
  readonly missing: readonly Missing[]
  readonly components: ReadonlyMap<string, number>
  readonly unseen: number
}

const NONE = 0

const ONCE = 1

const GONE: Unplaced = 'the page holds no element at the key this node names'

const UNNAMED: Unplaced = 'this node names no page element to carry its box'

const UNSTATED: Unplaced = 'the design states no box at this node'

const UNANCHORED: Unplaced = 'no paired element anchors the design in the page, so the design boxes cannot be placed'

const PLACED_WITHIN_PX = 4

const designPairs = (input: {readonly nodes: readonly OverlayNode[]; readonly rects: LiveRects}): readonly Paired[] =>
  input.nodes.flatMap((node): readonly Paired[] => {
    if (node.layer !== 'fom' || node.stated === null || node.drawnAt === null) return []
    const right = input.rects.get(node.drawnAt)
    return right === undefined ? [] : [{left: node.stated, right}]
  })

export const readRegistration = (input: {
  readonly nodes: readonly OverlayNode[]
  readonly rects: LiveRects
  readonly anchor: Anchor | null
}): Placed | null => {
  const {anchor} = input
  if (anchor === null) return null
  const rect = input.rects.get(anchor.domKey)
  if (rect === undefined) return null
  const from = readPlacing({left: anchor.fomBox, right: rect})
  if (from === null) return null
  return votedPlacing({pairs: designPairs(input), bin: PLACED_WITHIN_PX, from})
}

const area = (box: Box): number => box.w * box.h

type Boxed = {readonly box: Box} | {readonly why: Unplaced}

const readDrawnBox = (input: {
  readonly node: OverlayNode
  readonly rects: LiveRects
  readonly placing: Placing | null
}): Boxed => {
  const {node, placing} = input
  if (node.layer === 'fom') {
    if (node.stated === null) return {why: UNSTATED}
    if (placing === null) return {why: UNANCHORED}
    return {box: placeBox(node.stated, placing)}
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
    const boxed = readDrawnBox({node, rects: input.rects, placing: input.placing})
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
  const named = new Set(input.nodes.flatMap((node) => (node.drawnAt === null ? [] : [node.drawnAt])))
  return {
    drawn: drawn.toSorted((one, other) => area(other.box) - area(one.box)),
    missing: [...missing.values()],
    components,
    unseen: [...input.rects.keys()].filter((key) => !named.has(key)).length,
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
