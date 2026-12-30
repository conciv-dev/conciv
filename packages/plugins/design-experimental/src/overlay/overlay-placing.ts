import type {Box} from '../model/geometry.js'
import {readDelta, type Shift, type Unvoted, type Vote, votedOffset} from '../pairing/geometry.js'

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
