import type {Box} from '../model/geometry.js'

export type Shift = {readonly x: number; readonly y: number}

const HALF = 2

const NO_SHIFT: Shift = {x: 0, y: 0}

const readCentre = (box: Box): Shift => ({x: box.x + box.w / HALF, y: box.y + box.h / HALF})

export const readDelta = (input: {readonly left: Box; readonly right: Box}): Shift => {
  const left = readCentre(input.left)
  const right = readCentre(input.right)
  return {x: right.x - left.x, y: right.y - left.y}
}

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

export const iouNearness: Nearness = (input) => measureOverlap(input.left, input.right)

export const KEPT_NEARNESS: Nearness = measureNearness

export const fitShift = (deltas: readonly Shift[], bin: number): Shift => {
  const width = Math.max(bin, 1)
  const counted = new Map<string, Shift[]>()
  for (const delta of deltas) {
    const cell = `${Math.round(delta.x / width)}:${Math.round(delta.y / width)}`
    const members = counted.get(cell)
    if (members) members.push(delta)
    else counted.set(cell, [delta])
  }
  let mode: readonly Shift[] = []
  for (const members of counted.values()) if (members.length > mode.length) mode = members
  if (mode.length === 0) return NO_SHIFT
  const total = mode.reduce((sum, delta) => ({x: sum.x + delta.x, y: sum.y + delta.y}), NO_SHIFT)
  return {x: total.x / mode.length, y: total.y / mode.length}
}
