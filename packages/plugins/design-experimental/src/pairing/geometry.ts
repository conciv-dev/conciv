import type {Box} from '../model/geometry.js'
import type {Sided} from './sides.js'

export type Shift = {readonly x: number; readonly y: number}

const HALF = 2

export const NO_SHIFT: Shift = {x: 0, y: 0}

const readCentre = (box: Box): Shift => ({x: box.x + box.w / HALF, y: box.y + box.h / HALF})

export const readDelta = (input: {readonly left: Box; readonly right: Box}): Shift => {
  const left = readCentre(input.left)
  const right = readCentre(input.right)
  return {x: right.x - left.x, y: right.y - left.y}
}

export const shiftBox = (box: Box, shift: Shift): Box => ({...box, x: box.x - shift.x, y: box.y - shift.y})

export const measureOverlap = (left: Box, right: Box): number => {
  const width = Math.min(left.x + left.w, right.x + right.w) - Math.max(left.x, right.x)
  const height = Math.min(left.y + left.h, right.y + right.h) - Math.max(left.y, right.y)
  if (width <= 0 || height <= 0) return 0
  const shared = width * height
  const union = left.w * left.h + right.w * right.h - shared
  return union <= 0 ? 0 : shared / union
}

export const measureSiblingOverlap = (input: {readonly left: Sided; readonly right: Sided}, shift: Shift): number => {
  const left = input.left.node
  const right = input.right.node
  if (!('box' in left) || !('box' in right)) return 0
  if (left.children.length < 2 || left.children.length !== right.children.length) return 0
  let overlap = 1
  for (const [at, child] of left.children.entries()) {
    const other = right.children[at]
    if (other === undefined) return 0
    overlap = Math.min(overlap, measureOverlap(child.box, shiftBox(other.box, shift)))
    if (overlap === 0) break
  }
  return overlap
}

export const measureSpread = (boxes: readonly Box[]): number => {
  const areas = boxes.map((box) => box.w * box.h).toSorted((first, second) => first - second)
  const middle = areas[Math.floor(areas.length / HALF)] ?? 1
  return Math.max(Math.sqrt(middle), 1)
}

export type Nearness = (input: {
  readonly left: Box
  readonly right: Box
  readonly shift: Shift
  readonly scale: number
}) => number

export const measureNearness: Nearness = (input) => {
  const {left, right, shift} = input
  const delta = readDelta({left, right})
  const centreX = delta.x - shift.x
  const centreY = delta.y - shift.y
  const spanW = (right.w - left.w) / HALF
  const spanH = (right.h - left.h) / HALF
  const wasserstein = Math.hypot(centreX, centreY, spanW, spanH)
  return Math.exp(-wasserstein / input.scale)
}

export const iouNearness: Nearness = (input) => measureOverlap(input.left, shiftBox(input.right, input.shift))

export type Unvoted = 'no-framing' | 'no-deltas' | 'too-few-votes' | 'outvoted-by-the-rest' | 'runner-up-too-close'

export type Vote = {
  readonly shift: Shift
  readonly voted: number
  readonly against: number
  readonly of: number
  readonly voters: number
  readonly took: boolean
  readonly unvoted: Unvoted | null
}

export type Framing = (input: {
  readonly deltas: readonly Shift[]
  readonly voters: number
  readonly bin: number
  readonly from: Shift
}) => Vote

const NO_VOTES = 0

const LEAST_VOTES = 3

const LEAST_SHARE = 0.5

const MOST_RUNNER_UP = 0.8

const readUnvoted = (input: {
  readonly voted: number
  readonly against: number
  readonly voters: number
}): Unvoted | null => {
  if (input.voted === NO_VOTES) return 'no-deltas'
  if (input.voted < LEAST_VOTES) return 'too-few-votes'
  if (input.voted < input.voters * LEAST_SHARE) return 'outvoted-by-the-rest'
  if (input.against > input.voted * MOST_RUNNER_UP) return 'runner-up-too-close'
  return null
}

const countBins = (deltas: readonly Shift[], bin: number): readonly (readonly Shift[])[] => {
  const width = bin > 0 ? bin : 1
  const counted = new Map<string, Shift[]>()
  for (const delta of deltas) {
    const cell = `${Math.round(delta.x / width)}:${Math.round(delta.y / width)}`
    const members = counted.get(cell)
    if (members) members.push(delta)
    else counted.set(cell, [delta])
  }
  return [...counted.values()].toSorted((one, other) => other.length - one.length)
}

const readMean = (deltas: readonly Shift[]): Shift => {
  const total = deltas.reduce((sum, delta) => ({x: sum.x + delta.x, y: sum.y + delta.y}), NO_SHIFT)
  return {x: total.x / deltas.length, y: total.y / deltas.length}
}

const countVote = (input: {
  readonly deltas: readonly Shift[]
  readonly voters: number
  readonly bin: number
  readonly from: Shift
}) => {
  const bins = countBins(input.deltas, input.bin)
  const [mode, runnerUp] = bins
  return {
    mode: mode ?? [],
    voted: mode?.length ?? NO_VOTES,
    against: runnerUp?.length ?? NO_VOTES,
    of: input.deltas.length,
    voters: input.voters,
  }
}

export const modalOffset: Framing = (input) => {
  const {mode, ...counted} = countVote(input)
  if (counted.voted === NO_VOTES) return {...counted, shift: input.from, took: false, unvoted: 'no-deltas'}
  return {...counted, shift: readMean(mode), took: true, unvoted: null}
}

export const votedOffset: Framing = (input) => {
  const {mode, ...counted} = countVote(input)
  const unvoted = readUnvoted(counted)
  if (unvoted !== null) return {...counted, shift: input.from, took: false, unvoted}
  return {...counted, shift: readMean(mode), took: true, unvoted: null}
}

const NO_VOTE: Vote = {
  shift: NO_SHIFT,
  voted: NO_VOTES,
  against: NO_VOTES,
  of: NO_VOTES,
  voters: NO_VOTES,
  took: false,
  unvoted: 'no-framing',
}

export const blendNearness = (parts: readonly {readonly use: Nearness; readonly weight: number}[]): Nearness => {
  const [first] = parts
  if (first !== undefined && parts.length === 1) return first.use
  const total = parts.reduce((sum, part) => sum + part.weight, 0)
  return (input) => (total === 0 ? 0 : parts.reduce((sum, part) => sum + part.weight * part.use(input), 0) / total)
}

export const foldFraming =
  (stages: readonly Framing[]): Framing =>
  (input) =>
    stages.reduce<Vote>(
      (vote, stage) => {
        const next = stage({deltas: input.deltas, voters: input.voters, bin: input.bin, from: vote.shift})
        if (next.took || !vote.took) return next
        return {...next, shift: vote.shift, took: true, unvoted: null}
      },
      {...NO_VOTE, shift: input.from, of: input.deltas.length, voters: input.voters},
    )
