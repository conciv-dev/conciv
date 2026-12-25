import {
  placeBox,
  readDelta,
  readPlacing,
  votedPlacing,
  type Paired,
  type Placed,
  type Placing,
} from '../pairing/geometry.js'
import type {LiveRects} from './live-page.js'
import type {Anchor, Box, OverlayLayer, OverlayNode, Stated} from './overlay-rpc.js'

export type PlacedBy = 'partner' | 'projected'

export type Departure = 'agrees' | 'departs' | 'unpartnered'

export type Drawn = {
  readonly id: string
  readonly layer: OverlayLayer
  readonly key: string
  readonly name: string | null
  readonly box: Box
  readonly ghost: boolean
  readonly placedBy: PlacedBy | null
  readonly departure: Departure | null
  readonly partner: Box | null
  readonly node: OverlayNode
}

export type Unplaced =
  | 'the page holds no element at the key this node names'
  | 'the page builds no box at the element this reading was taken at, so there is nothing to draw what paints it on'
  | 'this node names no page element to carry its box'
  | 'the design states no box at this node'
  | 'no paired element anchors the design in the page, so the design boxes cannot be placed'

export type Missing = {readonly layer: OverlayLayer; readonly why: Unplaced; readonly nodes: number}

export type Collapsed = {
  readonly nodes: readonly Drawn[]
  readonly paints: number
  readonly positions: number
  readonly unread: number
}

export type DrawInput = {
  readonly nodes: readonly OverlayNode[]
  readonly layers: Readonly<Record<OverlayLayer, boolean>>
  readonly rects: LiveRects
  readonly placed: Placed | null
}

export type DrawOutput = {
  readonly drawn: readonly Drawn[]
  readonly missing: readonly Missing[]
  readonly collapsed: Collapsed
  readonly placedOnPartners: number
  readonly projected: number
  readonly departing: number
  readonly statedScale: number
  readonly components: ReadonlyMap<string, number>
  readonly unseen: number
}

const NONE = 0

const ONCE = 1

const GONE: Unplaced = 'the page holds no element at the key this node names'

const UNBOXED: Unplaced =
  'the page builds no box at the element this reading was taken at, so there is nothing to draw what paints it on'

const UNNAMED: Unplaced = 'this node names no page element to carry its box'

const UNSTATED: Unplaced = 'the design states no box at this node'

const UNANCHORED: Unplaced = 'no paired element anchors the design in the page, so the design boxes cannot be placed'

const PLACED_WITHIN_PX = 4

const AGREES_WITHIN_PX = 1

const AT_ITS_STATED_SIZE = 1

const PASSES_THROUGH: Stated = 'passes-through'

const LAYER_ORDER: Readonly<Record<OverlayLayer, number>> = {dom: 0, com: 1, cssom: 2, fom: 3}

const READ_FROM_THE_PAGE: OverlayLayer = 'cssom'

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

const placeOnPartner = (input: {readonly stated: Box; readonly partner: Box; readonly scale: number}): Placing => {
  const {partner, scale, stated} = input
  const sized = {x: stated.x * scale, y: stated.y * scale, w: stated.w * scale, h: stated.h * scale}
  const shift = readDelta({left: sized, right: partner})
  return {scale, x: shift.x, y: shift.y}
}

const area = (box: Box): number => box.w * box.h

const readDeparture = (input: {readonly box: Box; readonly partner: Box | null}): Departure => {
  const {box, partner} = input
  if (partner === null) return 'unpartnered'
  const agrees = Math.abs(box.w - partner.w) <= AGREES_WITHIN_PX && Math.abs(box.h - partner.h) <= AGREES_WITHIN_PX
  return agrees ? 'agrees' : 'departs'
}

type Boxed = {readonly box: Box; readonly placedBy: PlacedBy; readonly partner: Box | null} | {readonly why: Unplaced}

const readStatedScale = (placed: Placed | null): number =>
  placed !== null && placed.sizing.took ? placed.placing.scale : AT_ITS_STATED_SIZE

const readDesignBox = (input: {
  readonly node: OverlayNode
  readonly rects: LiveRects
  readonly placed: Placed | null
  readonly scale: number
}): Boxed => {
  const {node, placed} = input
  if (node.stated === null) return {why: UNSTATED}
  const partner = node.drawnAt === null ? undefined : input.rects.get(node.drawnAt)
  if (partner !== undefined) {
    const onPartner = placeOnPartner({stated: node.stated, partner, scale: input.scale})
    return {box: placeBox(node.stated, onPartner), placedBy: 'partner', partner}
  }
  if (placed === null) return {why: UNANCHORED}
  return {box: placeBox(node.stated, placed.placing), placedBy: 'projected', partner: null}
}

const readDrawnBox = (input: {
  readonly node: OverlayNode
  readonly rects: LiveRects
  readonly placed: Placed | null
  readonly scale: number
}): Boxed => {
  const {node} = input
  if (node.layer === 'fom') return readDesignBox(input)
  if (node.drawnAt === null) return {why: UNNAMED}
  const rect = input.rects.get(node.drawnAt)
  if (rect !== undefined) return {box: rect, placedBy: 'partner', partner: null}
  return {why: node.layer === READ_FROM_THE_PAGE ? UNBOXED : GONE}
}

const countMissing = (counted: Map<string, Missing>, layer: OverlayLayer, why: Unplaced): void => {
  const at = `${layer}:${why}`
  const held = counted.get(at)
  counted.set(at, {layer, why, nodes: (held?.nodes ?? NONE) + ONCE})
}

const collapses = (node: OverlayNode): boolean => node.layer === 'fom' && node.states === PASSES_THROUGH

const countStated = (nodes: readonly OverlayNode[], states: Stated): number =>
  nodes.filter((node) => node.layer === 'fom' && node.states === states).length

const countAuthored = (components: Map<string, number>, node: OverlayNode): void => {
  if (node.layer !== 'com') return
  const authored = node.sourceKey ?? node.name
  if (authored === null) return
  components.set(authored, (components.get(authored) ?? NONE) + ONCE)
}

const readOne = (input: {
  readonly node: OverlayNode
  readonly rects: LiveRects
  readonly placed: Placed | null
  readonly scale: number
}): Drawn | {readonly why: Unplaced} => {
  const {node} = input
  const boxed = readDrawnBox(input)
  if ('why' in boxed) return boxed
  const design = node.layer === 'fom'
  return {
    id: `${node.layer}:${node.key}`,
    layer: node.layer,
    key: node.key,
    name: node.name,
    box: boxed.box,
    ghost: design && node.pairedTo === null,
    placedBy: design ? boxed.placedBy : null,
    departure: design ? readDeparture({box: boxed.box, partner: boxed.partner}) : null,
    partner: boxed.partner,
    node,
  }
}

const byPaintingOrder = (one: Drawn, other: Drawn): number =>
  area(other.box) - area(one.box) || LAYER_ORDER[one.layer] - LAYER_ORDER[other.layer]

const countCollapsed = (input: {
  readonly nodes: readonly Drawn[]
  readonly stated: readonly OverlayNode[]
}): Collapsed => ({
  nodes: input.nodes,
  paints: countStated(input.stated, 'paints') + countStated(input.stated, 'paints-and-positions'),
  positions: countStated(input.stated, 'positions'),
  unread: countStated(input.stated, 'unread'),
})

const countPlaced = (design: readonly Drawn[], by: PlacedBy): number =>
  design.filter((one) => one.placedBy === by).length

const namedByRevision = (node: OverlayNode): readonly string[] =>
  node.layer === READ_FROM_THE_PAGE || node.drawnAt === null ? [] : [node.drawnAt]

export const overlayDrawn = (input: DrawInput): DrawOutput => {
  const drawn: Drawn[] = []
  const collapsed: Drawn[] = []
  const missing = new Map<string, Missing>()
  const components = new Map<string, number>()
  const scale = readStatedScale(input.placed)
  const shown = input.nodes.filter((node) => input.layers[node.layer])
  for (const node of shown) {
    countAuthored(components, node)
    const one = readOne({node, rects: input.rects, placed: input.placed, scale})
    if ('why' in one) countMissing(missing, node.layer, one.why)
    else if (collapses(node)) collapsed.push(one)
    else drawn.push(one)
  }
  const named = new Set(input.nodes.flatMap(namedByRevision))
  const design = drawn.filter((one) => one.layer === 'fom')
  return {
    drawn: drawn.toSorted(byPaintingOrder),
    missing: [...missing.values()],
    collapsed: countCollapsed({nodes: collapsed, stated: shown}),
    placedOnPartners: countPlaced(design, 'partner'),
    projected: countPlaced(design, 'projected'),
    departing: design.filter((one) => one.departure === 'departs').length,
    statedScale: scale,
    components,
    unseen: [...input.rects.keys()].filter((key) => !named.has(key)).length,
  }
}

export const collapsedAbove = (input: {readonly collapsed: readonly Drawn[]; readonly of: Drawn}): readonly Drawn[] => {
  const byKey = new Map(input.collapsed.map((one) => [one.key, one]))
  const walk = (key: string | null, chain: readonly Drawn[]): readonly Drawn[] => {
    if (key === null) return chain
    const over = byKey.get(key)
    return over === undefined ? chain : walk(over.node.parentKey, [...chain, over])
  }
  return walk(input.of.node.parentKey, [])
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
