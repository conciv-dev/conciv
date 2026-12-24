import {Effect} from 'effect'
import type {FomKind} from '../model/nodes.js'
import type {Ref} from '../model/ref.js'
import type {Candidacy, Candidates} from '../services/candidates.js'
import {measureSpread, readDelta} from './geometry.js'
import {address, readPlaced, type Sided} from './sides.js'
import {measureDice} from './text.js'

const FAMILY_AGREES = 1

const FAMILY_DOES_NOT_VOTE = 0

const SERVED_AS_A_LEAF: readonly FomKind[] = ['instance', 'component']

const statesWhatItHolds = (one: Sided): boolean =>
  !('kind' in one.node && SERVED_AS_A_LEAF.includes(one.node.kind) && one.placement.leaf)

const measureFamily = (left: Sided, right: Sided): number => {
  if (!statesWhatItHolds(left) || !statesWhatItHolds(right)) return FAMILY_DOES_NOT_VOTE
  return left.placement.family === right.placement.family ? FAMILY_AGREES : FAMILY_DOES_NOT_VOTE
}

const measureNear = (input: {readonly left: Sided; readonly right: Sided; readonly scale: number}): number => {
  const delta = readDelta({left: input.left.placement.box, right: input.right.placement.box})
  return 1 / (1 + Math.hypot(delta.x, delta.y) / input.scale)
}

const measurePromise = (input: {readonly left: Sided; readonly right: Sided; readonly scale: number}): number =>
  measureNear(input) + measureDice(input.left.words, input.right.words) + measureFamily(input.left, input.right)

const NEAREST_KEPT = 1

const FIRST = 0

type Promised = {readonly other: Sided; readonly near: number; readonly promise: number}

const bestFirst =
  (read: (one: Promised) => number) =>
  (first: Promised, second: Promised): number =>
    read(second) - read(first) || (first.other.ref.key < second.other.ref.key ? -1 : 1)

const readNear = (one: Promised): number => one.near

const readPromise = (one: Promised): number => one.promise

const keepBest = (input: {
  readonly from: Sided
  readonly against: readonly Sided[]
  readonly keep: number
  readonly scale: number
}): readonly Ref[] => {
  const scored = input.against.map((other): Promised => ({
    other,
    near: measureNear({left: input.from, right: other, scale: input.scale}),
    promise: measurePromise({left: input.from, right: other, scale: input.scale}),
  }))
  const kept = new Map<string, Ref>()
  for (const one of scored.toSorted(bestFirst(readPromise)).slice(FIRST, input.keep))
    kept.set(address(one.other.ref), one.other.ref)
  for (const one of scored.toSorted(bestFirst(readNear)).slice(FIRST, NEAREST_KEPT))
    kept.set(address(one.other.ref), one.other.ref)
  return [...kept.values()]
}

export const nearestCandidates: Candidates = (input) =>
  Effect.sync((): Candidacy => {
    const left = readPlaced(input.left)
    const right = readPlaced(input.right)
    const scale = measureSpread([...left, ...right].map((sided) => sided.placement.box))
    const forwards = new Map(
      left.map((from) => [address(from.ref), keepBest({from, against: right, keep: input.keep, scale})]),
    )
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
    }
  })
