import {COVER_ANCHOR} from '../model/edge.js'
import type {Machine} from '../model/machine.js'
import type {LiveRects} from './live-page.js'
import {readDesignNode, type Box, type FomNodeView, type OverlayNode, type Stated} from './overlay-rpc.js'

export type BoxesInput = {
  readonly nodes: readonly OverlayNode[]
  readonly rects: LiveRects
}

export type DrawnBox = {
  readonly id: string
  readonly box: Box
}

export type BoxesOutput = {
  readonly boxes: readonly DrawnBox[]
  readonly unpartnered: number
}

const NONE = 0

const ONE = 1

const STATES_NOTHING: Stated = 'passes-through'

const coveredBy = (node: FomNodeView): string => (node.coverId === null ? `node:${node.key}` : `cover:${node.coverId}`)

const anchorsItsCover = (node: FomNodeView): boolean => (node.coverLevel ?? COVER_ANCHOR) === COVER_ANCHOR

const saysSomething = (node: FomNodeView): boolean => node.states !== STATES_NOTHING

const carriedBy = (input: {readonly cover: readonly FomNodeView[]; readonly rects: LiveRects}): Box | null => {
  for (const node of [...input.cover.filter(anchorsItsCover), ...input.cover]) {
    const box = node.drawnAt === null ? undefined : input.rects.get(node.drawnAt)
    if (box !== undefined) return box
  }
  return null
}

export const overlayBoxes: Machine<BoxesInput, BoxesOutput> = (input) => {
  const covers = new Map<string, FomNodeView[]>()
  for (const node of input.nodes) {
    const design = readDesignNode(node)
    if (design === null) continue
    const at = coveredBy(design)
    covers.set(at, [...(covers.get(at) ?? []), design])
  }
  const boxes: DrawnBox[] = []
  let unpartnered = NONE
  for (const [at, cover] of covers) {
    if (!cover.some(saysSomething)) continue
    const box = carriedBy({cover, rects: input.rects})
    if (box === null) unpartnered += cover.length
    else boxes.push({id: at, box})
  }
  return {boxes, unpartnered}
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
