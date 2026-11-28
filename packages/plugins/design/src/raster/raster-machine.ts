export * as RasterMachine from './raster-machine.js'
import type {Box} from '../model/design.js'

export type Compared = {readonly mismatch: number; readonly mask: Uint8Array}

export type Bitmap = {readonly width: number; readonly height: number; readonly data: Uint8Array}

const MINIMUM_TRIM_SIDE = 2
const INK_THRESHOLD = 40
const DIFF_RED = [255, 0, 0, 255]

function clip(bitmap: Bitmap, box: Box): Box {
  const x = Math.max(0, Math.floor(box.x))
  const y = Math.max(0, Math.floor(box.y))
  return {
    x,
    y,
    w: Math.max(0, Math.min(bitmap.width - x, Math.ceil(box.w))),
    h: Math.max(0, Math.min(bitmap.height - y, Math.ceil(box.h))),
  }
}

export function crop(bitmap: Bitmap, box: Box): Bitmap {
  const area = clip(bitmap, box)
  const data = new Uint8Array(area.w * area.h * 4)
  Array.from({length: area.h}, (_unused, row) => row).forEach((row) => {
    const start = ((area.y + row) * bitmap.width + area.x) * 4
    data.set(bitmap.data.subarray(start, start + area.w * 4), row * area.w * 4)
  })
  return {width: area.w, height: area.h, data}
}

export function shared(a: Bitmap, b: Bitmap): {readonly a: Bitmap; readonly b: Bitmap} {
  const area = {x: 0, y: 0, w: Math.min(a.width, b.width), h: Math.min(a.height, b.height)}
  return {a: crop(a, area), b: crop(b, area)}
}

export function trim(bitmap: Bitmap, box: Box): Box {
  const area = clip(bitmap, box)
  if (area.w < MINIMUM_TRIM_SIDE || area.h < MINIMUM_TRIM_SIDE) return box
  const tile = crop(bitmap, area)
  const base = tile.data.slice(0, 4)
  const edges = {left: area.w, top: area.h, right: 0, bottom: 0}
  Array.from({length: area.w * area.h}, (_unused, index) => index).forEach((index) => {
    const inked = [0, 1, 2, 3].some(
      (channel) => Math.abs((tile.data[index * 4 + channel] ?? 0) - (base[channel] ?? 0)) > INK_THRESHOLD,
    )
    if (!inked) return
    const x = index % area.w
    const y = Math.floor(index / area.w)
    edges.left = Math.min(edges.left, x)
    edges.top = Math.min(edges.top, y)
    edges.right = Math.max(edges.right, x + 1)
    edges.bottom = Math.max(edges.bottom, y + 1)
  })
  if (edges.right === 0) return box
  return {x: area.x + edges.left, y: area.y + edges.top, w: edges.right - edges.left, h: edges.bottom - edges.top}
}

export function edgeMap(bitmap: Bitmap, threshold: number): Uint8Array {
  const {width, height, data} = bitmap
  const lum = Float32Array.from(
    {length: width * height},
    (_unused, i) => 0.299 * (data[i * 4] ?? 0) + 0.587 * (data[i * 4 + 1] ?? 0) + 0.114 * (data[i * 4 + 2] ?? 0),
  )
  const edges = new Uint8Array(width * height)
  lum.forEach((_value, here) => {
    const x = here % width
    const y = (here - x) / width
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) return
    const read = (dx: number, dy: number) => lum[(y + dy) * width + x + dx] ?? 0
    const gx = read(1, -1) + 2 * read(1, 0) + read(1, 1) - read(-1, -1) - 2 * read(-1, 0) - read(-1, 1)
    const gy = read(-1, 1) + 2 * read(0, 1) + read(1, 1) - read(-1, -1) - 2 * read(0, -1) - read(1, -1)
    edges[here] = Math.hypot(gx, gy) > threshold ? 1 : 0
  })
  return edges
}

export function medianRgb(bitmap: Bitmap, exclude: Uint8Array): readonly [number, number, number] {
  const histograms = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)]
  const counted = {kept: 0}
  Array.from({length: bitmap.width * bitmap.height}, (_unused, index) => index).forEach((index) => {
    if (exclude[index] === 1) return
    histograms.forEach((histogram, channel) => {
      const value = bitmap.data[index * 4 + channel] ?? 0
      histogram[value] = (histogram[value] ?? 0) + 1
    })
    counted.kept += 1
  })
  const median = (histogram: Uint32Array) => {
    const sums = {seen: 0}
    const found = histogram.findIndex((value) => {
      sums.seen += value
      return sums.seen >= counted.kept / 2
    })
    return found === -1 ? 0 : found
  }
  const [red, green, blue] = histograms.map(median)
  return [red ?? 0, green ?? 0, blue ?? 0]
}

export function backgroundRgb(bitmap: Bitmap, box: Box, threshold: number): readonly [number, number, number] {
  const cut = crop(bitmap, box)
  return medianRgb(cut, edgeMap(cut, threshold))
}

export function diffMask(output: Uint8Array, width: number, height: number): Uint8Array {
  return new Uint8Array(width * height).map((_unused, i) => {
    const red = output[i * 4] === 255 && output[i * 4 + 1] === 0 && output[i * 4 + 2] === 0
    return red && output[i * 4 + 3] === 255 ? 1 : 0
  })
}

export function paintDiff(bitmap: Bitmap, mask: Uint8Array, maskWidth: number): Bitmap {
  const data = new Uint8Array(bitmap.data)
  mask.forEach((value, index) => {
    if (value !== 1) return
    const x = index % maskWidth
    const y = (index - x) / maskWidth
    data.set(DIFF_RED, (y * bitmap.width + x) * 4)
  })
  return {...bitmap, data}
}
