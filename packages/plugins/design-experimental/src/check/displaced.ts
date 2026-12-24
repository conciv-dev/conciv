import type {Edge} from '../model/edge.js'
import type {DomNode} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Tree} from '../model/tree.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import type {Looked, LookedPair, UnreadShift} from '../tools/schemas.js'

const NOTHING = 0

export type By = {readonly dx: number; readonly dy: number}

export type Mover = {readonly design: Ref; readonly page: Ref}

export type Shift =
  | {readonly read: 'shifted'; readonly by: By}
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

const NO_PAIR_READ =
  'the comparison read no pair at this node, so nothing it says tells whether this node shifted or sits where the design puts it'

const sayWhatMovedIt = (input: {readonly by: By; readonly mover: Ref}): string =>
  `the two crops of this node agree better ${String(Math.abs(input.by.dx))} across and ${String(Math.abs(input.by.dy))} down than where each sits, so it draws what the design states and sits elsewhere; ${input.mover.key} is the nearest node around it that did not shift with it, so the finding is reported there, where the fault is, rather than at the node it moved`

const sayNothingNamedIt = (by: By): string =>
  `the two crops of this node agree better ${String(Math.abs(by.dx))} across and ${String(Math.abs(by.dy))} down than where each sits, so it draws what the design states and sits elsewhere, and no node around it both holds it and stayed put, so nothing here names what moved it: the finding stays where it was stated rather than being moved to a guess`

const sayNoneOfThemCouldBeRead = (input: {readonly by: By; readonly unread: number}): string =>
  `the two crops of this node agree better ${String(Math.abs(input.by.dx))} across and ${String(Math.abs(input.by.dy))} down than where each sits, so it draws what the design states and sits elsewhere, and of the nodes that hold it ${String(input.unread)} carry no reading of whether they shifted with it, named in unread, and none of the rest both stayed put and is paired to a design node, so nothing here names what moved it and none of those was ruled out either: the finding stays where it was stated rather than being moved to a guess`

const withinTheLengthTolerance = (by: By): boolean =>
  Math.abs(by.dx) <= MEASURED_TOLERANCES.lengthPx && Math.abs(by.dy) <= MEASURED_TOLERANCES.lengthPx

export const readShift = (pair: LookedPair | undefined): Shift => {
  if (pair === undefined) return {read: 'unread', reason: NO_PAIR_READ}
  const {registered} = pair
  if (registered.put !== 'measured') return {read: 'unread', reason: registered.reason}
  const {atOffset, atZero, dx, dy} = registered
  const by = {dx, dy}
  if (dx === NOTHING && dy === NOTHING) return {read: 'still'}
  if (atOffset <= atZero || withinTheLengthTolerance(by)) return {read: 'still'}
  return {read: 'shifted', by}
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

type Above = {readonly mover: Mover | null; readonly unread: readonly UnreadShift[]}

const heldAbove = (input: {
  readonly page: string
  readonly parents: ReadonlyMap<string, string>
  readonly pixels: Looked
  readonly pairs: readonly Edge[]
}): Above => {
  const unread: UnreadShift[] = []
  let at = input.parents.get(input.page)
  while (at !== undefined) {
    const above = pairedAt({pixels: input.pixels, page: at})
    const shift = readShift(above)
    if (shift.read === 'unread') unread.push({node: above?.target ?? {model: 'dom', key: at}, reason: shift.reason})
    if (shift.read === 'still' && above !== undefined) {
      const design = designPairedTo({pairs: input.pairs, page: at})
      if (design !== null) return {mover: {design, page: above.target}, unread}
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
  const shift = readShift(pairedAt({pixels: read.pixels, page: at.page.key}))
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
