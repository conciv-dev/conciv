import {Effect} from 'effect'
import type {Ref} from '../model/ref.js'
import type {Seed} from '../model/seed.js'
import type {FomKind} from '../model/nodes.js'
import type {Culled} from '../model/mapping.js'
import {carriesNothingOfItsOwn} from './wrappers.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {Candidates} from '../services/candidates.js'
import {address, readPlaced, type Sided} from './sides.js'
import {measureDice, normaliseText, readBigrams} from './text.js'
import {type Placement, readChildren, readPlacement} from './placement.js'
import {
  measureSiblingOverlap,
  measureSpread,
  NO_SHIFT,
  readDelta,
  type Shift,
  type Vote,
  votedOffset,
} from './geometry.js'

const FAMILY_AGREES = 1

const FAMILY_DOES_NOT_VOTE = 0

const SERVED_AS_A_LEAF: readonly FomKind[] = ['instance', 'component']

const statesWhatItHolds = (one: Sided): boolean =>
  !('kind' in one.node && SERVED_AS_A_LEAF.includes(one.node.kind) && one.placement.leaf)

const ONLY_CHILD = 1

type Carried = {readonly placement: Placement; readonly words: ReadonlySet<string>}

const readsThrough = (one: Sided): Carried => {
  const held = readChildren(one.node)
  const [only] = held
  if (!carriesNothingOfItsOwn(one) || held.length !== ONLY_CHILD || only === undefined)
    return {placement: one.placement, words: one.words}
  const placed = readPlacement(only)
  if (placed === null) return {placement: one.placement, words: one.words}
  return {placement: placed, words: readBigrams(normaliseText(placed.text))}
}

const measureFamily = (left: Sided, right: Sided): number => {
  if (!statesWhatItHolds(left) || !statesWhatItHolds(right)) return FAMILY_DOES_NOT_VOTE
  return readsThrough(left).placement.family === readsThrough(right).placement.family
    ? FAMILY_AGREES
    : FAMILY_DOES_NOT_VOTE
}

const measureNear = (input: {
  readonly left: Sided
  readonly right: Sided
  readonly scale: number
  readonly shift: Shift
}): number => {
  const delta = readDelta({left: input.left.placement.box, right: input.right.placement.box})
  return 1 / (1 + Math.hypot(delta.x - input.shift.x, delta.y - input.shift.y) / input.scale)
}

const measureTerms = (input: {
  readonly left: Sided
  readonly right: Sided
  readonly scale: number
  readonly shift: Shift
}): Culled['terms'] => ({
  near: Math.max(measureNear(input), measureSiblingOverlap(input, input.shift)),
  dice: measureDice(readsThrough(input.left).words, readsThrough(input.right).words),
  family: measureFamily(input.left, input.right),
})

const readTotal = (terms: Culled['terms']): number => terms.near + terms.dice + terms.family

const NEAREST_KEPT = 1

const FIRST = 0

const FIRST_RANK = 1

const NO_CUTOFF = 0

type Promised = {readonly other: Sided; readonly terms: Culled['terms']; readonly promise: number}

type Weighed = {readonly kept: readonly Ref[]; readonly culled: readonly Culled[]}

const assertedPartners = (seeds: readonly Seed[]): ReadonlyMap<string, ReadonlySet<string>> => {
  const held = new Map<string, Set<string>>()
  for (const seed of seeds) {
    const at = address(seed.left)
    const partners = held.get(at) ?? new Set<string>()
    partners.add(address(seed.right))
    held.set(at, partners)
  }
  return held
}

const bestFirst =
  (read: (one: Promised) => number) =>
  (first: Promised, second: Promised): number =>
    read(second) - read(first) || (first.other.ref.key < second.other.ref.key ? -1 : 1)

const readNear = (one: Promised): number => one.terms.near

const readPromise = (one: Promised): number => one.promise

const readDice = (one: Promised): number => one.terms.dice

const keepBest = (input: {
  readonly from: Sided
  readonly against: readonly Sided[]
  readonly asserted: ReadonlyMap<string, ReadonlySet<string>>
  readonly keep: number
  readonly scale: number
  readonly shift: Shift
}): Weighed => {
  const scored = input.against.map((other): Promised => {
    const terms = measureTerms({left: input.from, right: other, scale: input.scale, shift: input.shift})
    return {other, terms, promise: readTotal(terms)}
  })
  const ranked = scored.toSorted(bestFirst(readPromise))
  const ranks = new Map(ranked.map((one, at) => [address(one.other.ref), at + FIRST_RANK]))
  const kept = new Map<string, Ref>()
  for (const one of ranked.slice(FIRST, input.keep)) kept.set(address(one.other.ref), one.other.ref)
  for (const one of scored.toSorted(bestFirst(readNear)).slice(FIRST, NEAREST_KEPT))
    kept.set(address(one.other.ref), one.other.ref)
  const asserted = input.asserted.get(address(input.from.ref))
  for (const one of scored)
    if (asserted?.has(address(one.other.ref)) === true) kept.set(address(one.other.ref), one.other.ref)
  const dropped = ranked.filter((one) => !kept.has(address(one.other.ref)))
  const cutoff = ranked[Math.min(input.keep, ranked.length) - FIRST_RANK]?.promise ?? NO_CUTOFF
  const recorded = new Map<string, Promised>()
  for (const read of [readPromise, readNear, readDice])
    for (const one of dropped.toSorted(bestFirst(read)).slice(FIRST, input.keep))
      recorded.set(address(one.other.ref), one)
  const culled = [...recorded.values()].map((one): Culled => ({
    left: input.from.ref,
    candidate: one.other.ref,
    promise: one.promise,
    terms: one.terms,
    rank: ranks.get(address(one.other.ref)) ?? ranked.length,
    cutoff,
    kept: kept.size,
    considered: ranked.length,
    dropped: dropped.length,
  }))
  return {kept: [...kept.values()], culled}
}

const voteOffset = (input: {
  readonly left: readonly Sided[]
  readonly right: readonly Sided[]
  readonly bin: number
}): Vote => {
  const deltas = input.left.flatMap((from): readonly Shift[] =>
    input.right.map((other) => readDelta({left: from.placement.box, right: other.placement.box})),
  )
  return votedOffset({deltas, voters: input.left.length, bin: input.bin, from: NO_SHIFT})
}

export const nearestCandidates: Candidates = (input) =>
  Effect.gen(function* list() {
    const left = readPlaced(input.left)
    const right = readPlaced(input.right)
    const scale = measureSpread([...left, ...right].map((sided) => sided.placement.box))
    const vote = voteOffset({left, right, bin: input.bin})
    const {shift} = vote
    yield* Log.info('design voted on the offset between the two frames before it listed its candidates', {
      shifted: vote.took,
      shiftX: shift.x,
      shiftY: shift.y,
      unvoted: vote.unvoted,
      voted: vote.voted,
      against: vote.against,
      voters: vote.voters,
      deltas: vote.of,
    })
    const asserted = assertedPartners(input.seeds)
    const weighed = new Map(
      left.map((from) => [
        address(from.ref),
        keepBest({from, against: right, asserted, keep: input.keep, scale, shift}),
      ]),
    )
    const forwards = new Map([...weighed].map(([from, one]) => [from, one.kept]))
    const backwards = new Map<string, string[]>()
    for (const [from, chosen] of forwards)
      for (const ref of chosen) {
        const callers = backwards.get(address(ref))
        if (callers) callers.push(from)
        else backwards.set(address(ref), [from])
      }
    const byAddress = new Map(left.map((sided) => [address(sided.ref), sided.ref]))
    const considered = left.length * right.length
    const kept = [...forwards.values()].reduce((sum, chosen) => sum + chosen.length, 0)
    return {
      of: (node) =>
        forwards.get(address(node)) ??
        (backwards.get(address(node)) ?? []).flatMap((from) => {
          const ref = byAddress.get(from)
          return ref === undefined ? [] : [ref]
        }),
      dropped: considered - kept,
      culled: [...weighed.values()].flatMap((one) => one.culled),
    }
  })
