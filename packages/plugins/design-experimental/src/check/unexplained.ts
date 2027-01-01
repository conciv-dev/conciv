import type {Hint} from '../hints/hint.js'
import {FIXED_AXES} from '../hints/reach.js'
import type {Delta} from '../model/check.js'
import type {Size} from '../model/geometry.js'
import {causeOfDelta} from '../tools/departures.js'
import {NO_PAIR_READ, readShift} from './displaced.js'
import {MEASURED_TOLERANCES} from '../pairing/tolerances.js'
import {beyondTheDisplacementFloor, type By} from './image-levels.js'
import type {Cause, Looked, LookedDifference, LookedPair, Registered, Unexplained} from '../tools/schemas.js'

const NOTHING = 0

const VIOLATED: Delta['honoured'] = 'violated'

const HELD: Delta['honoured'] = 'honoured'

type Found = Omit<Unexplained, 'place' | 'pictures'>

const UNNAMED =
  'these pixels differ inside the region and no node of either tree owns a box that covers them, so the vocabulary does not reach them at all: nothing states what should be here'

const UNSTATED =
  'these pixels differ and the vocabulary states nothing about this design node on this page element at this width'

type Boxes = Readonly<Record<string, {readonly box: Size}>>

type PicturedBoxes = {readonly design: Boxes; readonly page: Boxes} | null

const saySizeDifference = (boxes: PicturedBoxes, difference: LookedDifference): string => {
  if (!boxes || !difference.design || !difference.target) return ''
  const design = boxes.design[difference.design.key]?.box
  const page = boxes.page[difference.target.key]?.box
  if (!design || !page) return ''
  const sizes = FIXED_AXES.filter(({dim}) => design[dim] !== page[dim]).map(
    ({axis, dim}) => `the ${axis} is ${design[dim]}px in the design and ${page[dim]}px on the page`,
  )
  return sizes.length === NOTHING ? '' : `. Check the layout and its children because ${sizes.join(', and ')}`
}

const nearlyRegistered = (pair: LookedPair | undefined): By | null => {
  if (pair === undefined || pair.registered.put !== 'measured') return null
  const {dx, dy, atZero, atOffset} = pair.registered
  const by = {dx, dy}
  if (atOffset <= atZero || beyondTheDisplacementFloor(by)) return null
  return dx === NOTHING && dy === NOTHING ? null : by
}

const sayItNearlyRegistered = (by: By | null): string =>
  by === null
    ? ''
    : `. The two crops of this node agree better ${String(Math.abs(by.dx))} across and ${String(
        Math.abs(by.dy),
      )} down than where each sits, which is within the ${String(
        MEASURED_TOLERANCES.lengthPx,
      )}px floor a displacement is reported at, so this pass reports it as sitting where the design puts it; no statement the check weighs compares where a node sits, so an offset this small is evidence of a difference in place that no departure of this answer can carry`

const underTheirKinds = (contradicts: readonly Cause[]): string =>
  [...new Set(contradicts.map((cause) => cause.kind))].toSorted().join(', ')

const sayWhatItContradicts = (contradicts: readonly Cause[]): string =>
  `The ${underTheirKinds(contradicts)} statements listed in contradicts held, but the pixels still differ. This finding does not change the verdict`

type Unverdicted = {readonly advisory: number; readonly unanswered: number}

const NOTHING_LEFT: Unverdicted = {advisory: NOTHING, unanswered: NOTHING}

const ONE = 1

const sayStatements = (count: number): string =>
  count === ONE ? 'one statement about it' : `${String(count)} statements about it`

const sayAdvisory = (count: number): string =>
  `${sayStatements(count)} ${count === ONE ? 'was' : 'were'} answered advisory rather than with a verdict`

const sayNeverScored = (count: number): string =>
  `${sayStatements(count)} ${count === ONE ? 'was' : 'were'} never scored here at all`

const sayWhatReachedNoVerdict = (left: Unverdicted): string =>
  left.unanswered === NOTHING
    ? sayAdvisory(left.advisory)
    : left.advisory === NOTHING
      ? sayNeverScored(left.unanswered)
      : `${sayAdvisory(left.advisory)} and ${sayNeverScored(left.unanswered)}`

const sayNothingReachedAVerdict = (left: Unverdicted): string =>
  `this node differs and the vocabulary does state something about it at this width, but no statement about it was answered with a verdict here: ${sayWhatReachedNoVerdict(left)}, so nothing the vocabulary says about it is evidence either way`

const sayWhatHeldAmongThem = (input: {readonly contradicts: readonly Cause[]; readonly left: Unverdicted}): string =>
  `this node differs and ${sayWhatReachedNoVerdict(input.left)}, so the vocabulary is no evidence either way about those; the ${input.contradicts.length === ONE ? 'one statement' : `${String(input.contradicts.length)} statements`} it did answer honoured, under ${underTheirKinds(input.contradicts)}, these pixels contradict, which contradicts names in full and readings holds the places each was read at. Not every statement about this node was honoured, so this is not that case; it is no departure either, because no statement was violated and the page is scored no worse for it; it is evidence that the channels that answered honoured here are blind at this node, and the statements nothing scored say nothing either way`

const sayItMoved = (input: {readonly dx: number; readonly dy: number}): string =>
  `the two crops of this node agree better ${String(Math.abs(input.dx))} across and ${String(Math.abs(input.dy))} down than where each sits, so what it draws is intact and displaced rather than wrong: the fault is in whatever moved it, and this node is not reported as a finding of its own`

const NO_CAUSE: readonly Cause[] = []

const NOTHING_REGISTERED: Registered = {put: 'unread', reason: NO_PAIR_READ}

const countedAt = (pair: LookedPair | undefined): Pick<Found, 'pixels' | 'differing' | 'registered'> => ({
  pixels: pair?.pixels ?? NOTHING,
  differing: pair?.differing ?? NOTHING,
  registered: pair?.registered ?? NOTHING_REGISTERED,
})

const samePair = (one: Pick<LookedPair, 'design' | 'target'>, difference: LookedDifference): boolean =>
  one.design.key === difference.design?.key && one.target.key === difference.target?.key

type Reads = {readonly says: Found['says']; readonly contradicts: readonly Cause[]; readonly left: Unverdicted}

const contradictedBy = (held: readonly Delta[]): readonly Cause[] => {
  const causes = new Map<string, Cause>()
  for (const delta of held) {
    const cause = causeOfDelta(delta)
    causes.set(JSON.stringify(cause), cause)
  }
  return [...causes.values()]
}

const whatTheVocabularySays = (input: {
  readonly difference: LookedDifference
  readonly hints: readonly Hint[]
  readonly deltas: readonly Delta[]
}): Reads | null => {
  const states = input.hints.filter((hint) => 'target' in hint && samePair(hint, input.difference))
  if (states.length === NOTHING) return {says: 'unstated', contradicts: NO_CAUSE, left: NOTHING_LEFT}
  const answered = input.deltas.filter(({pair}) => samePair({design: pair.left, target: pair.right}, input.difference))
  if (answered.some((delta) => delta.honoured === VIOLATED)) return null
  const held = answered.filter((delta) => delta.honoured === HELD)
  const honoured = new Set(held.map((delta) => JSON.stringify(delta.hint)))
  if (answered.length === held.length && states.every((hint) => honoured.has(JSON.stringify(hint))))
    return {says: 'honoured', contradicts: contradictedBy(answered), left: NOTHING_LEFT}
  const read = new Set(answered.map((delta) => JSON.stringify(delta.hint)))
  return {
    says: 'unscored',
    contradicts: contradictedBy(held),
    left: {
      advisory: answered.length - held.length,
      unanswered: states.filter((hint) => !read.has(JSON.stringify(hint))).length,
    },
  }
}

const sayWhy = (reads: Reads): string => {
  if (reads.says === 'unnamed') return UNNAMED
  if (reads.says === 'unstated') return UNSTATED
  if (reads.says !== 'unscored') return sayWhatItContradicts(reads.contradicts)
  return reads.contradicts.length === NOTHING
    ? sayNothingReachedAVerdict(reads.left)
    : sayWhatHeldAmongThem({contradicts: reads.contradicts, left: reads.left})
}

const unexplainedBy = (input: {
  readonly difference: LookedDifference
  readonly boxes: PicturedBoxes
  readonly pairs: readonly LookedPair[]
  readonly hints: readonly Hint[]
  readonly deltas: readonly Delta[]
}): readonly Found[] => {
  const {difference} = input
  const stands = {
    design: difference.design,
    target: difference.target,
    box: difference.box,
    expectedByChance: difference.expectedByChance,
  }
  const pair = input.pairs.find((one) => samePair(one, difference))
  const counted = countedAt(pair)
  if (difference.design === null) return [{...stands, ...counted, says: 'unnamed', why: UNNAMED, contradicts: []}]
  const shift = readShift(pair)
  if (shift.read === 'shifted')
    return [{...stands, ...counted, says: 'moved', why: sayItMoved(shift.by), contradicts: []}]
  const reads = whatTheVocabularySays(input)
  if (reads === null) return []
  const size = saySizeDifference(input.boxes, difference)
  const near = sayItNearlyRegistered(nearlyRegistered(pair))
  return [
    {...stands, ...counted, says: reads.says, why: sayWhy(reads) + size + near, contradicts: [...reads.contradicts]},
  ]
}

export const readUnexplained = (input: {
  readonly pixels: Looked
  readonly boxes: PicturedBoxes
  readonly stated: {readonly hints: readonly Hint[]; readonly deltas: readonly Delta[]}
}): readonly Found[] =>
  [...input.pixels.differences, ...input.pixels.unattributed].flatMap((difference) =>
    unexplainedBy({
      difference,
      boxes: input.boxes,
      pairs: input.pixels.pairs,
      hints: input.stated.hints,
      deltas: input.stated.deltas,
    }),
  )
