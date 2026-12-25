import type {Box} from '../model/geometry.js'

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

export const KEPT_NEARNESS: Nearness = measureNearness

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

export type Placing = {readonly scale: number; readonly x: number; readonly y: number}

export const UNPLACED: Placing = {scale: 1, x: 0, y: 0}

export type Paired = {readonly left: Box; readonly right: Box}

const sizeBox = (box: Box, scale: number): Box => ({
  x: box.x * scale,
  y: box.y * scale,
  w: box.w * scale,
  h: box.h * scale,
})

export const placeBox = (box: Box, placing: Placing): Box => {
  const sized = sizeBox(box, placing.scale)
  return {...sized, x: sized.x + placing.x, y: sized.y + placing.y}
}

export const readPlacing = (pair: Paired): Placing | null => {
  if (pair.left.w <= 0 || pair.right.w <= 0) return null
  const scale = pair.right.w / pair.left.w
  const shift = readDelta({left: sizeBox(pair.left, scale), right: pair.right})
  return {scale, x: shift.x, y: shift.y}
}

export type Sizing = {
  readonly scale: number
  readonly voted: number
  readonly against: number
  readonly of: number
  readonly voters: number
  readonly took: boolean
  readonly unvoted: Unvoted | null
}

export type Placed = {readonly placing: Placing; readonly sizing: Sizing; readonly shift: Vote}

export type Registering = (input: {
  readonly pairs: readonly Paired[]
  readonly bin: number
  readonly from: Placing
}) => Placed

const SCALE_BIN = 0.025

const SIZED_PX = 1

const readScales = (pairs: readonly Paired[]): readonly Shift[] =>
  pairs
    .filter((pair) => pair.left.w >= SIZED_PX && pair.right.w >= SIZED_PX)
    .map((pair) => ({x: pair.right.w / pair.left.w, y: 0}))

const votedSizing = (input: {readonly pairs: readonly Paired[]; readonly from: number}): Sizing => {
  const deltas = readScales(input.pairs)
  const vote = votedOffset({deltas, voters: deltas.length, bin: SCALE_BIN, from: {x: input.from, y: 0}})
  return {
    scale: vote.shift.x,
    voted: vote.voted,
    against: vote.against,
    of: vote.of,
    voters: vote.voters,
    took: vote.took,
    unvoted: vote.unvoted,
  }
}

export const votedPlacing: Registering = (input) => {
  const sizing = votedSizing({pairs: input.pairs, from: input.from.scale})
  const deltas = input.pairs.map((pair) => readDelta({left: sizeBox(pair.left, sizing.scale), right: pair.right}))
  const shift = votedOffset({deltas, voters: deltas.length, bin: input.bin, from: {x: input.from.x, y: input.from.y}})
  return {placing: {scale: sizing.scale, x: shift.shift.x, y: shift.shift.y}, sizing, shift}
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

export const KEPT_FRAMING: Framing = modalOffset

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
