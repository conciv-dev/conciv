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

export type Vote = {
  readonly shift: Shift
  readonly voted: number
  readonly against: number
  readonly of: number
  readonly took: boolean
}

export type Framing = (input: {readonly deltas: readonly Shift[]; readonly bin: number; readonly from: Shift}) => Vote

const LEAST_VOTES = 3

const MOST_RUNNER_UP = 0.8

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

const countVote = (input: {readonly deltas: readonly Shift[]; readonly bin: number; readonly from: Shift}) => {
  const bins = countBins(input.deltas, input.bin)
  const [mode, runnerUp] = bins
  return {
    mode: mode ?? [],
    voted: mode?.length ?? 0,
    against: runnerUp?.length ?? 0,
    of: input.deltas.length,
  }
}

export const modalOffset: Framing = (input) => {
  const {mode, voted, against, of} = countVote(input)
  if (voted === 0) return {shift: input.from, voted, against, of, took: false}
  return {shift: readMean(mode), voted, against, of, took: true}
}

export const votedOffset: Framing = (input) => {
  const {mode, voted, against, of} = countVote(input)
  const clear = voted >= LEAST_VOTES && against <= voted * MOST_RUNNER_UP
  if (!clear) return {shift: input.from, voted, against, of, took: false}
  return {shift: readMean(mode), voted, against, of, took: true}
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
  readonly took: boolean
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
  const vote = votedOffset({deltas: readScales(input.pairs), bin: SCALE_BIN, from: {x: input.from, y: 0}})
  return {scale: vote.shift.x, voted: vote.voted, against: vote.against, of: vote.of, took: vote.took}
}

export const votedPlacing: Registering = (input) => {
  const sizing = votedSizing({pairs: input.pairs, from: input.from.scale})
  const deltas = input.pairs.map((pair) => readDelta({left: sizeBox(pair.left, sizing.scale), right: pair.right}))
  const shift = votedOffset({deltas, bin: input.bin, from: {x: input.from.x, y: input.from.y}})
  return {placing: {scale: sizing.scale, x: shift.shift.x, y: shift.shift.y}, sizing, shift}
}

const NO_VOTE: Vote = {shift: NO_SHIFT, voted: 0, against: 0, of: 0, took: false}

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
    stages.reduce((vote, stage) => stage({deltas: input.deltas, bin: input.bin, from: vote.shift}), {
      ...NO_VOTE,
      shift: input.from,
      of: input.deltas.length,
    })
