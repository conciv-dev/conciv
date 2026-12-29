import type {Edge} from '../model/edge.js'
import type {DomNode} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import type {Looked, LookedPair, UnreadShift} from '../tools/schemas.js'
import {beyondTheDisplacementFloor, type By} from './image-levels.js'

const NOTHING = 0

const ONE_NODE = 1

export type Mover = {readonly design: Ref; readonly page: Ref}

export type Shift =
  | {readonly read: 'shifted'; readonly by: By}
  | {readonly read: 'unlike'; readonly by: By; readonly reason: string}
  | {readonly read: 'still'}
  | {readonly read: 'unread'; readonly reason: string}

export type Displaced =
  | {readonly moved: 'by'; readonly shifted: Ref; readonly mover: Mover; readonly by: By; readonly why: string}
  | {
      readonly moved: 'unattributed'
      readonly shifted: Ref
      readonly by: By
      readonly unread: readonly UnreadShift[]
      readonly why: string
    }

export const NO_PAIR_READ =
  'the comparison read no pair at this node, so nothing it says tells whether this node shifted or sits where the design puts it'

const sayWhatMovedIt = (input: {readonly by: By; readonly mover: Ref}): string =>
  `the two crops of this node agree better ${String(Math.abs(input.by.dx))} across and ${String(Math.abs(input.by.dy))} down than where each sits, so it draws what the design states and sits elsewhere; ${input.mover.key} is the nearest node around it that did not shift with it, so the finding is reported there, where the fault is, rather than at the node it moved`

const sayNothingNamedIt = (by: By): string =>
  `the two crops of this node agree better ${String(Math.abs(by.dx))} across and ${String(Math.abs(by.dy))} down than where each sits, so it draws what the design states and sits elsewhere, and no node around it both holds it and stayed put, so nothing here names what moved it: the finding stays where it was stated rather than being moved to a guess`

const sayNoneOfThemCouldBeRead = (input: {readonly by: By; readonly unread: number}): string =>
  `the two crops of this node agree better ${String(Math.abs(input.by.dx))} across and ${String(Math.abs(input.by.dy))} down than where each sits, so it draws what the design states and sits elsewhere, and of the nodes that hold it ${String(input.unread)} carry no reading of whether they shifted with it, named in unread, and none of the rest both stayed put and is paired to a design node, so nothing here names what moved it and none of those was ruled out either: the finding stays where it was stated rather than being moved to a guess`

const sayTheDesignHoldsSeveralNodesThere = (designs: number): string =>
  `the design pairs ${String(designs)} of its own nodes to this page node, so the crops the comparison measured there were cut for one of them and this reading cannot say which: nothing here establishes whether this node shifted with the one below it or stayed put, and naming it as what moved that node would name a design node this run never measured it against`

export const readShift = (pair: LookedPair | undefined): Shift => {
  if (pair === undefined) return {read: 'unread', reason: NO_PAIR_READ}
  const {registered} = pair
  if (registered.put === 'unread') return {read: 'unread', reason: registered.reason}
  const {atOffset, atZero, dx, dy} = registered
  const by = {dx, dy}
  if (registered.put === 'unlike') return {read: 'unlike', by, reason: registered.reason}
  if (dx === NOTHING && dy === NOTHING) return {read: 'still'}
  if (atOffset <= atZero || !beyondTheDisplacementFloor(by)) return {read: 'still'}
  return {read: 'shifted', by}
}

const pairsAt = (input: {readonly pixels: Looked; readonly page: string}): readonly LookedPair[] =>
  input.pixels.pairs.filter((one) => one.target.key === input.page)

const pairedAt = (input: {
  readonly pixels: Looked
  readonly design: string
  readonly page: string
}): LookedPair | undefined =>
  input.pixels.pairs.find((one) => one.target.key === input.page && one.design.key === input.design)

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

type Above = {readonly mover: Mover | null; readonly unread: readonly UnreadShift[]}

const designsPairedTo = (input: {readonly pairs: readonly Edge[]; readonly page: string}): number =>
  input.pairs.filter((edge) => edge.kind === 'fom-dom' && edge.right.key === input.page).length

const heldAbove = (input: {
  readonly page: string
  readonly parents: ReadonlyMap<string, string>
  readonly pixels: Looked
  readonly pairs: readonly Edge[]
}): Above => {
  const unread: UnreadShift[] = []
  let at = input.parents.get(input.page)
  while (at !== undefined) {
    const above = pairsAt({pixels: input.pixels, page: at})
    const [only] = above
    const held = Math.max(above.length, designsPairedTo({pairs: input.pairs, page: at}))
    if (held > ONE_NODE) unread.push({node: {model: 'dom', key: at}, reason: sayTheDesignHoldsSeveralNodesThere(held)})
    else {
      const shift = readShift(only)
      if (shift.read === 'unread' || shift.read === 'unlike')
        unread.push({node: only?.target ?? {model: 'dom', key: at}, reason: shift.reason})
      if (shift.read === 'still' && only !== undefined) return {mover: {design: only.design, page: only.target}, unread}
    }
    at = input.parents.get(at)
  }
  return {mover: null, unread}
}

export const readDisplaced = (input: {
  readonly at: {readonly design: Ref; readonly page: Ref | null}
  readonly read: {readonly pixels: Looked; readonly dom: Tree<DomNode> | null; readonly pairs: readonly Edge[]}
}): Displaced | null => {
  const {at, read} = input
  if (at.page === null || read.dom === null) return null
  const shift = readShift(pairedAt({pixels: read.pixels, design: at.design.key, page: at.page.key}))
  if (shift.read !== 'shifted') return null
  const {by} = shift
  const above = heldAbove({
    page: at.page.key,
    parents: readParents(read.dom),
    pixels: read.pixels,
    pairs: read.pairs,
  })
  const {mover} = above
  if (mover === null)
    return {
      moved: 'unattributed',
      shifted: at.design,
      by,
      unread: above.unread,
      why:
        above.unread.length === NOTHING
          ? sayNothingNamedIt(by)
          : sayNoneOfThemCouldBeRead({by, unread: above.unread.length}),
    }
  return {moved: 'by', shifted: at.design, mover, by, why: sayWhatMovedIt({by, mover: mover.design})}
}

export const movedTo = (displaced: Displaced | null): Mover | null =>
  displaced?.moved === 'by' ? displaced.mover : null
