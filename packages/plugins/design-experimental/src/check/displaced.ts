import type {Edge} from '../model/edge.js'
import type {DomNode} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import type {Looked, LookedPair} from '../tools/schemas.js'

const NOTHING = 0

export type By = {readonly dx: number; readonly dy: number}

export type Mover = {readonly design: Ref; readonly page: Ref}

export type Displaced =
  | {readonly moved: 'by'; readonly shifted: Ref; readonly mover: Mover; readonly by: By; readonly why: string}
  | {readonly moved: 'unattributed'; readonly shifted: Ref; readonly by: By; readonly why: string}

const sayWhatMovedIt = (input: {readonly by: By; readonly mover: Ref}): string =>
  `the two crops of this node agree better ${String(Math.abs(input.by.dx))} across and ${String(Math.abs(input.by.dy))} down than where each sits, so it draws what the design states and sits elsewhere; ${input.mover.key} is the nearest node around it that did not shift with it, so the finding is reported there, where the fault is, rather than at the node it moved`

const sayNothingNamedIt = (by: By): string =>
  `the two crops of this node agree better ${String(Math.abs(by.dx))} across and ${String(Math.abs(by.dy))} down than where each sits, so it draws what the design states and sits elsewhere, and no node around it both holds it and stayed put, so nothing here names what moved it: the finding stays where it was stated rather than being moved to a guess`

const registeredApart = (pair: LookedPair | undefined): By | null => {
  if (pair === undefined || pair.registered.put !== 'measured') return null
  const {atOffset, atZero, dx, dy} = pair.registered
  if (dx === NOTHING && dy === NOTHING) return null
  return atOffset > atZero ? {dx, dy} : null
}

const withinTheLengthTolerance = (by: By): boolean =>
  Math.abs(by.dx) <= MEASURED_TOLERANCES.lengthPx && Math.abs(by.dy) <= MEASURED_TOLERANCES.lengthPx

export const readShift = (pair: LookedPair | undefined): By | null => {
  const by = registeredApart(pair)
  return by === null || withinTheLengthTolerance(by) ? null : by
}

const pairedAt = (input: {readonly pixels: Looked; readonly page: string}): LookedPair | undefined =>
  input.pixels.pairs.find((one) => one.target.key === input.page)

const readParents = (tree: Tree<DomNode>): ReadonlyMap<string, string> => {
  const held = new Map<string, string>()
  const walk = (node: DomNode): void => {
    for (const child of node.children) {
      held.set(child.key, node.key)
      walk(child)
    }
  }
  walk(tree.root)
  return held
}

const designPairedTo = (input: {readonly pairs: readonly Edge[]; readonly page: string}): Ref | null =>
  input.pairs.find((edge) => edge.kind === 'fom-dom' && edge.right.key === input.page)?.left ?? null

const heldAbove = (input: {
  readonly page: string
  readonly parents: ReadonlyMap<string, string>
  readonly pixels: Looked
  readonly pairs: readonly Edge[]
}): Mover | null => {
  let at = input.parents.get(input.page)
  while (at !== undefined) {
    const above = pairedAt({pixels: input.pixels, page: at})
    const design = designPairedTo({pairs: input.pairs, page: at})
    if (above !== undefined && design !== null && readShift(above) === null) return {design, page: above.target}
    at = input.parents.get(at)
  }
  return null
}

export const readDisplaced = (input: {
  readonly at: {readonly design: Ref; readonly page: Ref | null}
  readonly read: {readonly pixels: Looked; readonly dom: Tree<DomNode> | null; readonly pairs: readonly Edge[]}
}): Displaced | null => {
  const {at, read} = input
  if (at.page === null || read.dom === null) return null
  const by = readShift(pairedAt({pixels: read.pixels, page: at.page.key}))
  if (by === null) return null
  const mover = heldAbove({
    page: at.page.key,
    parents: readParents(read.dom),
    pixels: read.pixels,
    pairs: read.pairs,
  })
  if (mover === null) return {moved: 'unattributed', shifted: at.design, by, why: sayNothingNamedIt(by)}
  return {moved: 'by', shifted: at.design, mover, by, why: sayWhatMovedIt({by, mover: mover.design})}
}

export const movedTo = (displaced: Displaced | null): Mover | null =>
  displaced?.moved === 'by' ? displaced.mover : null
