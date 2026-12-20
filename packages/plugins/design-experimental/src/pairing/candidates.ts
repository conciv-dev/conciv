import {Effect} from 'effect'
import type {Candidacy, Candidates} from '../services/candidates.js'
import {measureSpread, readDelta} from './geometry.js'
import {address, readPlaced, type Sided} from './sides.js'
import {measureDice} from './text.js'

const FAMILY_AGREES = 1

const measurePromise = (input: {readonly left: Sided; readonly right: Sided; readonly scale: number}): number => {
  const {left, right} = input
  const delta = readDelta({left: left.placement.box, right: right.placement.box})
  const near = 1 / (1 + Math.hypot(delta.x, delta.y) / input.scale)
  const text = measureDice(left.words, right.words)
  const family = left.placement.family === right.placement.family ? FAMILY_AGREES : 0
  return near + text + family
}

const keepBest = (input: {
  readonly from: Sided
  readonly against: readonly Sided[]
  readonly keep: number
  readonly scale: number
}) =>
  input.against
    .map((other) => ({other, promise: measurePromise({left: input.from, right: other, scale: input.scale})}))
    .toSorted(
      (first, second) => second.promise - first.promise || (first.other.ref.key < second.other.ref.key ? -1 : 1),
    )
    .slice(0, input.keep)
    .map((scored) => scored.other.ref)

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
