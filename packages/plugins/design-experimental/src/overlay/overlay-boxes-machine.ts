import {COVER_ANCHOR} from '../model/edge.js'
import {INSET_SIDES, type Padding} from '../model/geometry.js'
import type {Machine} from '../model/machine.js'
import type {LiveRects} from './browser/live-page.js'
import {readDesignNode, type Box, type FomNodeView, type OverlayNode, type Stated} from './overlay-rpc.js'

export type BoxesInput = {
  readonly nodes: readonly OverlayNode[]
  readonly rects: LiveRects
}

export type DrawnBox = {
  readonly id: string
  readonly key: string
  readonly frames: string
  readonly box: Box
  readonly padding: Padding | null
}

export type HandedDown = {
  readonly to: string
  readonly from: string
  readonly padding: Padding
}

export type BoxesOutput = {
  readonly boxes: readonly DrawnBox[]
  readonly unpartnered: number
  readonly handedDown: readonly HandedDown[]
}

const NONE = 0

const ONE = 1

const ONE_CHILD = 1

const NO_INSET = 0

const STATES_NOTHING: Stated = 'passes-through'

const PAINTING: readonly Stated[] = ['paints', 'paints-and-positions']

type Design = {
  readonly byKey: ReadonlyMap<string, FomNodeView>
  readonly children: ReadonlyMap<string, number>
}

const readDesign = (nodes: readonly FomNodeView[]): Design => {
  const children = new Map<string, number>()
  for (const node of nodes) {
    if (node.parentKey === null) continue
    children.set(node.parentKey, (children.get(node.parentKey) ?? NONE) + ONE)
  }
  return {byKey: new Map(nodes.map((node) => [node.key, node])), children}
}

const rootsTheDesign = (design: Design, node: FomNodeView): boolean =>
  node.parentKey === null || !design.byKey.has(node.parentKey)

const wrapsOneThing = (design: Design, node: FomNodeView): boolean => design.children.get(node.key) === ONE_CHILD

const paints = (node: FomNodeView): boolean => PAINTING.includes(node.states)

const insideAnInstance = (design: Design, node: FomNodeView): boolean => {
  const over = node.parentKey === null ? undefined : design.byKey.get(node.parentKey)
  if (over === undefined) return false
  return over.componentKey !== null || insideAnInstance(design, over)
}

const placedOnThePage = (input: {readonly node: FomNodeView; readonly rects: LiveRects}): boolean =>
  input.node.drawnAt !== null && input.rects.has(input.node.drawnAt)

const scaffolds = (input: {
  readonly design: Design
  readonly node: FomNodeView
  readonly rects: LiveRects
}): boolean => {
  const {design, node} = input
  if (!placedOnThePage(input)) return false
  if (rootsTheDesign(design, node)) return true
  if (insideAnInstance(design, node)) return true
  return wrapsOneThing(design, node) && !paints(node)
}

const statesIt = (side: number | null | undefined): boolean => side !== null && side !== undefined && side !== NO_INSET

const inheritedSide = (own: number | null | undefined, over: number | null | undefined): number | null =>
  statesIt(own) ? (own ?? null) : statesIt(over) ? (over ?? null) : (own ?? null)

const inherited = (input: {readonly own: Padding | null; readonly over: Padding | null}): Padding | null => {
  const {own, over} = input
  if (over === null) return own
  const merged = {
    top: inheritedSide(own?.top, over.top),
    right: inheritedSide(own?.right, over.right),
    bottom: inheritedSide(own?.bottom, over.bottom),
    left: inheritedSide(own?.left, over.left),
  }
  return INSET_SIDES.some((side) => merged[side] !== (own?.[side] ?? null)) ? merged : own
}

const handedDownTo = (input: {
  readonly design: Design
  readonly node: FomNodeView
  readonly dropped: ReadonlySet<string>
}): readonly FomNodeView[] => {
  const {design, node} = input
  const over = node.parentKey === null ? undefined : design.byKey.get(node.parentKey)
  if (over === undefined || !input.dropped.has(over.key) || !wrapsOneThing(design, over)) return []
  return [over, ...handedDownTo({...input, node: over})]
}

const coveredBy = (node: FomNodeView): string => (node.coverId === null ? `node:${node.key}` : `cover:${node.coverId}`)

const spans = (box: Box): number => box.w * box.h

const innermostLast = (one: DrawnBox, other: DrawnBox): number => spans(other.box) - spans(one.box)

const anchorsItsCover = (node: FomNodeView): boolean => (node.coverLevel ?? COVER_ANCHOR) === COVER_ANCHOR

const saysSomething = (node: FomNodeView): boolean => node.states !== STATES_NOTHING

const carriedBy = (input: {
  readonly cover: readonly FomNodeView[]
  readonly rects: LiveRects
}): {readonly box: Box; readonly stands: FomNodeView} | null => {
  for (const node of [...input.cover.filter(anchorsItsCover), ...input.cover]) {
    const box = node.drawnAt === null ? undefined : input.rects.get(node.drawnAt)
    if (box !== undefined) return {box, stands: node}
  }
  return null
}

export const overlayBoxes: Machine<BoxesInput, BoxesOutput> = (input) => {
  const stated = input.nodes.flatMap((node) => {
    const design = readDesignNode(node)
    return design === null ? [] : [design]
  })
  const design = readDesign(stated)
  const dropped = new Set(
    stated.filter((node) => scaffolds({design, node, rects: input.rects})).map((node) => node.key),
  )
  const handedDown: HandedDown[] = []
  const covers = new Map<string, FomNodeView[]>()
  const carries = new Map<string, Padding | null>()
  const framedBy = new Map<string, string>()
  for (const node of stated) {
    if (dropped.has(node.key)) continue
    const over = handedDownTo({design, node, dropped})
    const held = over.reduce((carried, wrapper) => {
      const merged = inherited({own: carried, over: wrapper.positions?.padding ?? null})
      if (merged === carried || merged === null) return carried
      handedDown.push({to: node.key, from: wrapper.key, padding: merged})
      return merged
    }, node.positions?.padding ?? null)
    carries.set(node.key, held)
    framedBy.set(node.key, over[over.length - ONE]?.key ?? node.key)
    const at = coveredBy(node)
    covers.set(at, [...(covers.get(at) ?? []), node])
  }
  const boxes: DrawnBox[] = []
  let unpartnered = NONE
  for (const [at, cover] of covers) {
    const padding = cover.map((node) => carries.get(node.key) ?? null).find((held) => held !== null) ?? null
    if (!cover.some(saysSomething) && padding === null) continue
    const carried = carriedBy({cover, rects: input.rects})
    if (carried === null) unpartnered += cover.length
    else
      boxes.push({
        id: at,
        key: carried.stands.key,
        frames: framedBy.get(carried.stands.key) ?? carried.stands.key,
        box: carried.box,
        padding,
      })
  }
  return {boxes: boxes.toSorted(innermostLast), unpartnered, handedDown}
}

const counted = (input: {readonly many: number; readonly one: string; readonly more: string}): string =>
  `${String(input.many)} ${input.many === ONE ? input.one : input.more}`

export const saidAbout = (read: BoxesOutput): string => {
  const boxes = counted({many: read.boxes.length, one: 'box', more: 'boxes'})
  if (read.unpartnered === NONE) return `${boxes} drawn, and the page built a partner for every design node here`
  const left = counted({many: read.unpartnered, one: 'design node', more: 'design nodes'})
  const them = read.unpartnered === ONE ? 'it' : 'them'
  return `${boxes} drawn, and ${left} left out because the page built no partner for ${them}`
}
