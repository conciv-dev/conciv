import {PNG} from 'pngjs'
import type {Box} from '../model/geometry.js'

export type Pixels = {readonly width: number; readonly height: number; readonly data: Uint8Array}

export type Rgb = readonly [number, number, number]

export type Raster = Pixels & {
  readonly background: (box: Box) => Rgb
  readonly crop: (box: Box) => Raster
  readonly png: () => Uint8Array
}

export const CHANNELS = 4

const LEVELS = 256

const EDGE_THRESHOLD = 48

const RED_LUMINANCE = 0.299

const GREEN_LUMINANCE = 0.587

const BLUE_LUMINANCE = 0.114

const SOBEL_CENTRE_WEIGHT = 2

const HALF = 2

const SUB_FILTER = 1

const PNG_WRITE = {filterType: SUB_FILTER} as const

const BLACK: Rgb = [0, 0, 0]

export const readPng = (bytes: Uint8Array): Pixels | null => {
  try {
    const decoded = PNG.sync.read(Buffer.from(bytes))
    return {width: decoded.width, height: decoded.height, data: new Uint8Array(decoded.data)}
  } catch {
    return null
  }
}

export const writePng = (pixels: Pixels): Uint8Array => {
  const encoded = new PNG({width: pixels.width, height: pixels.height, ...PNG_WRITE})
  encoded.data = Buffer.from(pixels.data)
  return new Uint8Array(PNG.sync.write(encoded, PNG_WRITE))
}

export const createRaster = (pixels: Pixels): Raster => ({
  ...pixels,
  background: (box) => {
    const cut = region({pixels, box})
    return medianRgb({pixels: cut, exclude: edgeMap(cut)})
  },
  crop: (box) => createRaster(region({pixels, box})),
  png: () => writePng(pixels),
})

const clipped = (input: {box: Box; width: number; height: number}): Box => {
  const x = Math.min(Math.max(Math.round(input.box.x), 0), input.width)
  const y = Math.min(Math.max(Math.round(input.box.y), 0), input.height)
  return {
    x,
    y,
    w: Math.min(Math.max(Math.round(input.box.w), 0), input.width - x),
    h: Math.min(Math.max(Math.round(input.box.h), 0), input.height - y),
  }
}

const region = (input: {pixels: Pixels; box: Box}): Pixels => {
  const {pixels} = input
  const {x, y, w, h} = clipped({box: input.box, width: pixels.width, height: pixels.height})
  const data = new Uint8Array(w * h * CHANNELS)
  for (let row = 0; row < h; row += 1) {
    const start = ((y + row) * pixels.width + x) * CHANNELS
    data.set(pixels.data.subarray(start, start + w * CHANNELS), row * w * CHANNELS)
  }
  return {width: w, height: h, data}
}

const luminanceMap = (pixels: Pixels): Float32Array => {
  const {width, height, data} = pixels
  const luminance = new Float32Array(width * height)
  for (let index = 0; index < luminance.length; index += 1) {
    luminance[index] =
      RED_LUMINANCE * (data[index * CHANNELS] ?? 0) +
      GREEN_LUMINANCE * (data[index * CHANNELS + 1] ?? 0) +
      BLUE_LUMINANCE * (data[index * CHANNELS + 2] ?? 0)
  }
  return luminance
}

const edgeMap = (pixels: Pixels): Uint8Array => {
  const {width, height} = pixels
  const luminance = luminanceMap(pixels)
  const brightness = (index: number): number => luminance[index] ?? 0
  const edges = new Uint8Array(width * height)
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const above = (y - 1) * width + x
      const here = y * width + x
      const below = (y + 1) * width + x
      const topLeft = brightness(above - 1)
      const topRight = brightness(above + 1)
      const bottomLeft = brightness(below - 1)
      const bottomRight = brightness(below + 1)
      const horizontal =
        topRight +
        SOBEL_CENTRE_WEIGHT * brightness(here + 1) +
        bottomRight -
        topLeft -
        SOBEL_CENTRE_WEIGHT * brightness(here - 1) -
        bottomLeft
      const vertical =
        bottomLeft +
        SOBEL_CENTRE_WEIGHT * brightness(below) +
        bottomRight -
        topLeft -
        SOBEL_CENTRE_WEIGHT * brightness(above) -
        topRight
      edges[here] = Math.hypot(horizontal, vertical) > EDGE_THRESHOLD ? 1 : 0
    }
  }
  return edges
}

const channelMedian = (input: {histogram: Uint32Array; count: number}): number => {
  const {histogram, count} = input
  let seen = 0
  for (let value = 0; value < LEVELS; value += 1) {
    seen += histogram[value] ?? 0
    if (seen >= count / HALF) return value
  }
  return 0
}

const medianRgb = (input: {pixels: Pixels; exclude: Uint8Array}): Rgb => {
  const {pixels, exclude} = input
  const histograms = [new Uint32Array(LEVELS), new Uint32Array(LEVELS), new Uint32Array(LEVELS)]
  let kept = 0
  for (let index = 0; index < pixels.width * pixels.height; index += 1) {
    if (exclude[index] === 1) continue
    kept += 1
    histograms.forEach((histogram, channel) => {
      const value = pixels.data[index * CHANNELS + channel] ?? 0
      histogram[value] = (histogram[value] ?? 0) + 1
    })
  }
  if (kept === 0) return BLACK
  const [red, green, blue] = histograms.map((histogram) => channelMedian({histogram, count: kept}))
  return [red ?? 0, green ?? 0, blue ?? 0]
}
