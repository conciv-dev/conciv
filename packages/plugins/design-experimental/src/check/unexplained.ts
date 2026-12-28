import type {Hint} from '../hints/hint.js'
import type {Delta} from '../model/check.js'
import type {Ref} from '../model/ref.js'
import type {Cause, Looked, LookedDifference, LookedPair, Registered, Unexplained} from '../tools/schemas.js'
import {causeOfDelta} from '../tools/departures.js'
import {NO_PAIR_READ, readShift} from './displaced.js'

const NOTHING = 0

const VIOLATED: Delta['honoured'] = 'violated'

const HELD: Delta['honoured'] = 'honoured'

type Found = Omit<Unexplained, 'place' | 'pictures'>

const UNNAMED =
  'these pixels differ inside the region and no node of either tree owns a box that covers them, so the vocabulary does not reach them at all: nothing states what should be here'

const UNSTATED =
  'this node differs and the vocabulary states nothing about it at this width, so no channel was in a position to call it right or wrong'

const HONOURED =
  'this node differs although every statement the vocabulary makes about it was honoured, so what differs here is something none of those statements describes'

const underTheirKinds = (contradicts: readonly Cause[]): string =>
  [...new Set(contradicts.map((cause) => cause.kind))].toSorted().join(', ')

const sayWhatItContradicts = (contradicts: readonly Cause[]): string =>
  `${HONOURED}: the pixels of this region contradict what the check answered honoured over them, which contradicts names in full and readings holds the places each was read at, under ${underTheirKinds(contradicts)}. It is no departure, because no statement was violated and the page is scored no worse for it; it is evidence that these channels are blind at this node, and the statements they answer for are not the ones to trust here`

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

type Named = {readonly design: string | null; readonly target: string | null}

const named = (one: {readonly design: Ref | null; readonly target: Ref | null}): Named => ({
  design: one.design?.key ?? null,
  target: one.target?.key ?? null,
})

const theSameNode = (one: Named, other: Named): boolean =>
  one.design !== null && one.design === other.design && (one.target === null || one.target === other.target)

const statedAbout = (input: {readonly hint: Hint; readonly design: string}): boolean =>
  'design' in input.hint && input.hint.design.key === input.design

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
  readonly design: string
  readonly hints: readonly Hint[]
  readonly deltas: readonly Delta[]
}): Reads | null => {
  const states = input.hints.filter((hint) => statedAbout({hint, design: input.design}))
  if (states.length === NOTHING) return {says: 'unstated', contradicts: NO_CAUSE, left: NOTHING_LEFT}
  const answered = input.deltas.filter((delta) => statedAbout({hint: delta.hint, design: input.design}))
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
  readonly pairs: readonly LookedPair[]
  readonly hints: readonly Hint[]
  readonly deltas: readonly Delta[]
}): readonly Found[] => {
  const {difference} = input
  const at = named(difference)
  const stands = {
    design: difference.design,
    target: difference.target,
    box: difference.box,
    expectedByChance: difference.expectedByChance,
  }
  const pair = input.pairs.find((one) => theSameNode(named(one), at))
  const counted = countedAt(pair)
  if (at.design === null) return [{...stands, ...counted, says: 'unnamed', why: UNNAMED, contradicts: []}]
  const shift = readShift(pair)
  if (shift.read === 'shifted')
    return [{...stands, ...counted, says: 'moved', why: sayItMoved(shift.by), contradicts: []}]
  const reads = whatTheVocabularySays({design: at.design, hints: input.hints, deltas: input.deltas})
  if (reads === null) return []
  return [{...stands, ...counted, says: reads.says, why: sayWhy(reads), contradicts: [...reads.contradicts]}]
}

export const readUnexplained = (input: {
  readonly pixels: Looked
  readonly stated: {readonly hints: readonly Hint[]; readonly deltas: readonly Delta[]}
}): readonly Found[] =>
  [...input.pixels.differences, ...input.pixels.unattributed].flatMap((difference) =>
    unexplainedBy({
      difference,
      pairs: input.pixels.pairs,
      hints: input.stated.hints,
      deltas: input.stated.deltas,
    }),
  )
