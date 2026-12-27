import type {Box} from '../../src/model/geometry.js'
import type {Pixels, Rgb} from '../../src/raster/raster.js'

const CHANNELS = 4

const OPAQUE = 255

const ALPHA = 3

const HALF = 2

export const WHITE: Rgb = [255, 255, 255]

export const FILL: Rgb = [40, 80, 160]

export const INK: Rgb = [255, 32, 32]

export const OTHER_INK: Rgb = [32, 64, 255]

export const painted = (input: {
  readonly side: number
  readonly ground: Rgb
  readonly box: Box
  readonly ink: Rgb
}): Pixels => {
  const {side, ground, box, ink} = input
  const data = new Uint8Array(side * side * CHANNELS)
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const inside = x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h
      const colour = inside ? ink : ground
      data.set([colour[0], colour[1], colour[2], OPAQUE], (y * side + x) * CHANNELS)
    }
  }
  return {width: side, height: side, data}
}

export const flat = (input: {readonly side: number; readonly colour: Rgb}): Pixels =>
  painted({side: input.side, ground: input.colour, box: {x: 0, y: 0, w: 0, h: 0}, ink: input.colour})

const blended = (a: Rgb, b: Rgb): Rgb => [
  Math.round((a[0] + b[0]) / HALF),
  Math.round((a[1] + b[1]) / HALF),
  Math.round((a[2] + b[2]) / HALF),
]

const atDepth = (depth: number): Rgb => {
  if (depth > 0) return WHITE
  if (depth === 0) return blended(FILL, WHITE)
  return FILL
}

export const softEdgedBox = (input: {readonly side: number; readonly inset: number}): Pixels => {
  const {side, inset} = input
  const data = new Uint8Array(side * side * CHANNELS)
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const colour = atDepth(Math.min(x - inset, y - inset, side - 1 - inset - x, side - 1 - inset - y))
      data.set([colour[0], colour[1], colour[2], OPAQUE], (y * side + x) * CHANNELS)
    }
  }
  return {width: side, height: side, data}
}

export const markedPixels = (mask: Pixels): readonly {readonly x: number; readonly y: number}[] => {
  const marked: {x: number; y: number}[] = []
  for (let y = 0; y < mask.height; y += 1) {
    for (let x = 0; x < mask.width; x += 1) {
      if ((mask.data[(y * mask.width + x) * CHANNELS + ALPHA] ?? 0) > 0) marked.push({x, y})
    }
  }
  return marked
}
