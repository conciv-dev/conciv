export * as FillStackMachine from './fill-stack-machine.js'
import {
  color,
  colorBurn,
  colorDodge,
  darken,
  difference,
  exclusion,
  hardLight,
  hue,
  lighten,
  luminosity,
  multiply,
  normal,
  overlay,
  saturation,
  screen,
  softLight,
} from 'color-blend'
import {parse, rgb} from 'culori'
import type {Layer, Stop} from '../model/design.js'
import type {Bitmap} from '../raster/raster-machine.js'

type Rgba = {readonly r: number; readonly g: number; readonly b: number; readonly a: number}

type Blend = typeof normal

type Point = {readonly x: number; readonly y: number}

const CHANNELS = 4
const TRANSPARENT: Rgba = {r: 0, g: 0, b: 0, a: 0}
const BLENDS: Readonly<Record<string, Blend>> = {
  NORMAL: normal,
  PASS_THROUGH: normal,
  MULTIPLY: multiply,
  SCREEN: screen,
  OVERLAY: overlay,
  DARKEN: darken,
  LIGHTEN: lighten,
  COLOR_DODGE: colorDodge,
  COLOR_BURN: colorBurn,
  HARD_LIGHT: hardLight,
  SOFT_LIGHT: softLight,
  DIFFERENCE: difference,
  EXCLUSION: exclusion,
  HUE: hue,
  SATURATION: saturation,
  COLOR: color,
  LUMINOSITY: luminosity,
}
const SCALES: Readonly<Record<string, 'cover' | 'contain' | 'fill'>> = {FILL: 'cover', FIT: 'contain', STRETCH: 'fill'}
const FILTERS = ['saturation', 'exposure']
const GRADIENTS = ['linear-gradient', 'radial-gradient']

export function canvasSize(box: {readonly w: number; readonly h: number}, assetScale: number) {
  return {width: Math.max(1, Math.round(box.w * assetScale)), height: Math.max(1, Math.round(box.h * assetScale))}
}

export function imageRefs(layers: readonly Layer[]): string[] {
  return layers.flatMap((layer) => (layer.ref === undefined ? [] : [layer.ref]))
}

export type Resize = {readonly ref: string; readonly key: string; readonly width: number; readonly height: number}

type Size = {readonly width: number; readonly height: number}

function resizeKey(ref: string, size: Size) {
  return `${ref}@${size.width}x${size.height}`
}

function drawnSize(layer: Layer, image: Size, canvas: Size, assetScale: number): Size {
  if (layer.scale === 'TILE') {
    const width = Math.max(1, Math.round(image.width * (layer.scalingFactor ?? 1) * assetScale))
    return {width, height: Math.max(1, Math.round((image.height * width) / image.width))}
  }
  const fit = SCALES[layer.scale ?? 'FILL'] ?? 'cover'
  const scaleX = canvas.width / image.width
  const scaleY = canvas.height / image.height
  const scale = fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY)
  return {
    width: Math.max(1, Math.round(image.width * (fit === 'fill' ? scaleX : scale))),
    height: Math.max(1, Math.round(image.height * (fit === 'fill' ? scaleY : scale))),
  }
}

export function resizes(input: {
  readonly layers: readonly Layer[]
  readonly images: Readonly<Record<string, Size>>
  readonly width: number
  readonly height: number
  readonly assetScale: number
}): Resize[] {
  return input.layers.flatMap((layer) => {
    const image = layer.ref === undefined ? undefined : input.images[layer.ref]
    if (layer.type !== 'image' || layer.ref === undefined || image === undefined) return []
    const size = drawnSize(layer, image, input, input.assetScale)
    return [{ref: layer.ref, key: resizeKey(layer.ref, size), ...size}]
  })
}

export function flatten(input: {
  readonly id: string
  readonly layers: readonly Layer[]
  readonly images: Readonly<Record<string, Bitmap>>
  readonly resized: Readonly<Record<string, Bitmap>>
  readonly width: number
  readonly height: number
  readonly backdrop: string | null
  readonly assetScale: number
}): {readonly bitmap: Bitmap; readonly notes: readonly string[]} {
  const {width, height} = input
  const base = filled(width, height, input.backdrop === null ? TRANSPARENT : rgba(input.backdrop, 1))
  const bitmap = input.layers.reduce((below, layer) => {
    const drawn = drawLayer(layer, input)
    return drawn === null ? below : blended(below, drawn, layer)
  }, base)
  return {bitmap, notes: input.layers.flatMap((layer) => layerNotes(input.id, layer))}
}

function rgba(value: string, opacity: number): Rgba {
  const parsed = parse(value)
  if (parsed === undefined) return TRANSPARENT
  const channels = rgb(parsed)
  return {
    r: Math.round(channels.r * 255),
    g: Math.round(channels.g * 255),
    b: Math.round(channels.b * 255),
    a: (channels.alpha ?? 1) * opacity,
  }
}

function filled(width: number, height: number, paint: Rgba): Bitmap {
  return pixels(width, height, () => paint)
}

function pixels(width: number, height: number, at: (x: number, y: number) => Rgba): Bitmap {
  const data = new Uint8Array(width * height * CHANNELS)
  Array.from({length: height}, (_unused, y) => y).forEach((y) =>
    Array.from({length: width}, (_unused, x) => x).forEach((x) => {
      const paint = at(x, y)
      data.set([paint.r, paint.g, paint.b, Math.round(paint.a * 255)], (y * width + x) * CHANNELS)
    }),
  )
  return {width, height, data}
}

function pixelAt(bitmap: Bitmap, x: number, y: number): Rgba {
  const index = (y * bitmap.width + x) * CHANNELS
  return {
    r: bitmap.data[index] ?? 0,
    g: bitmap.data[index + 1] ?? 0,
    b: bitmap.data[index + 2] ?? 0,
    a: (bitmap.data[index + 3] ?? 0) / 255,
  }
}

function blended(below: Bitmap, drawn: Bitmap, layer: Layer): Bitmap {
  const blend = BLENDS[layer.blend] ?? normal
  return pixels(below.width, below.height, (x, y) => {
    const top = pixelAt(drawn, x, y)
    const mixed = blend(pixelAt(below, x, y), {...top, a: top.a * layer.opacity})
    return {r: Math.round(mixed.r), g: Math.round(mixed.g), b: Math.round(mixed.b), a: mixed.a}
  })
}

function drawLayer(
  layer: Layer,
  input: {
    readonly images: Readonly<Record<string, Bitmap>>
    readonly resized: Readonly<Record<string, Bitmap>>
    readonly width: number
    readonly height: number
    readonly assetScale: number
  },
): Bitmap | null {
  const {width, height} = input
  if (layer.type === 'solid') return filled(width, height, rgba(layer.color ?? '', 1))
  if (GRADIENTS.includes(layer.type)) return gradient(layer, width, height)
  const original = layer.ref === undefined ? undefined : input.images[layer.ref]
  if (layer.type !== 'image' || layer.ref === undefined || original === undefined) return null
  const source = input.resized[resizeKey(layer.ref, drawnSize(layer, original, input, input.assetScale))]
  if (source === undefined) return null
  const image = layer.filters === undefined ? source : modulated(source, layer.filters)
  return layer.scale === 'TILE' ? tiled(image, width, height) : placed(image, width, height)
}

function gradient(layer: Layer, width: number, height: number): Bitmap {
  const [start = {x: 0, y: 0}, end = {x: 0, y: 1}] = layer.handles ?? []
  const stops = layer.stops ?? []
  const radial = layer.type === 'radial-gradient'
  return pixels(width, height, (x, y) => {
    const point = {x: (x + 0.5) / width, y: (y + 0.5) / height}
    return stopColor(stops, radial ? radialAt(point, start, end) : linearAt(point, start, end))
  })
}

function linearAt(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const length = dx * dx + dy * dy
  return length === 0 ? 0 : ((point.x - start.x) * dx + (point.y - start.y) * dy) / length
}

function radialAt(point: Point, start: Point, end: Point): number {
  const radius = Math.hypot(end.x - start.x, end.y - start.y)
  return radius === 0 ? 0 : Math.hypot(point.x - start.x, point.y - start.y) / radius
}

function stopColor(stops: readonly Stop[], at: number): Rgba {
  const offset = Math.min(1, Math.max(0, at)) * 100
  const after = stops.findIndex((stop) => stop.at >= offset)
  const first = stops[0]
  const last = stops.at(-1)
  if (first === undefined || last === undefined) return TRANSPARENT
  if (after <= 0) return rgba((after === 0 ? first : last).color, (after === 0 ? first : last).opacity)
  const from = stops[after - 1] ?? first
  const to = stops[after] ?? last
  const share = to.at === from.at ? 0 : (offset - from.at) / (to.at - from.at)
  const a = rgba(from.color, from.opacity)
  const b = rgba(to.color, to.opacity)
  const mix = (p: number, q: number) => p + (q - p) * share
  return {r: Math.round(mix(a.r, b.r)), g: Math.round(mix(a.g, b.g)), b: Math.round(mix(a.b, b.b)), a: mix(a.a, b.a)}
}

function modulated(image: Bitmap, filters: Readonly<Record<string, number>>): Bitmap {
  const saturate = 1 + (filters.saturation ?? 0)
  const brighten = 1 + (filters.exposure ?? 0)
  const clamp = (value: number) => Math.round(Math.min(255, Math.max(0, value)))
  return pixels(image.width, image.height, (x, y) => {
    const pixel = pixelAt(image, x, y)
    const grey = 0.299 * pixel.r + 0.587 * pixel.g + 0.114 * pixel.b
    const channel = (value: number) => clamp((grey + (value - grey) * saturate) * brighten)
    return {r: channel(pixel.r), g: channel(pixel.g), b: channel(pixel.b), a: pixel.a}
  })
}

function placed(image: Bitmap, width: number, height: number): Bitmap {
  const left = Math.round((width - image.width) / 2)
  const top = Math.round((height - image.height) / 2)
  return pixels(width, height, (x, y) => {
    const u = x - left
    const v = y - top
    if (u < 0 || v < 0 || u >= image.width || v >= image.height) return TRANSPARENT
    return pixelAt(image, u, v)
  })
}

function tiled(image: Bitmap, width: number, height: number): Bitmap {
  return pixels(width, height, (x, y) => pixelAt(image, x % image.width, y % image.height))
}

function layerNotes(id: string, layer: Layer): string[] {
  const blend = layer.blend in BLENDS ? [] : [`blend ${layer.blend} drawn as normal`]
  const scale =
    layer.scale === undefined || layer.scale === 'TILE' || layer.scale in SCALES
      ? []
      : [`scale ${layer.scale} drawn as cover`]
  const filters = Object.keys(layer.filters ?? {})
    .filter((name) => !FILTERS.includes(name))
    .map((name) => `filter ${name} left out`)
  const shape =
    layer.type === 'image' || layer.type === 'solid' || GRADIENTS.includes(layer.type) ? [] : [`${layer.type} left out`]
  return [...blend, ...scale, ...filters, ...shape].map((note) => `${id} ${note}`)
}
