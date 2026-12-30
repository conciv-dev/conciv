import type {Box} from '../model/geometry.js'
import {CHANNEL_MAX, type Color, type FomPaint, type FomPaintStop} from '../model/paint.js'

const HEX = 16

const SHORT_HEX = 4

const LONG_HEX = 7

const ALPHA_HEX = 9

const OPAQUE = 1

const UNMEASURED = 0

const UNREAD = null

export type Spelling = Readonly<Record<string, string>>

const KEYWORDS: Readonly<Record<string, Color>> = {
  white: {r: CHANNEL_MAX, g: CHANNEL_MAX, b: CHANNEL_MAX, a: OPAQUE, token: null},
  black: {r: UNMEASURED, g: UNMEASURED, b: UNMEASURED, a: OPAQUE, token: null},
}

const BOUND = /^var\(--(?<name>[^,)]+?)(?:,(?<fallback>.*))?\)$/u

const RGBA = /^rgba?\(\s*(?<r>[\d.]+)\s*[, ]\s*(?<g>[\d.]+)\s*[, ]\s*(?<b>[\d.]+)\s*(?:[,/]\s*(?<a>[\d.]+)\s*)?\)$/u

export const variableKey = (name: string): string => name.toLowerCase().replaceAll(' ', '-')

export const asTheFileNamesIt = (token: string | null, names: Spelling): string | null =>
  token === null ? null : (names[variableKey(token)] ?? token)

export const readBound = (written: string): {readonly value: string | null; readonly token: string | null} => {
  const found = BOUND.exec(written)?.groups
  if (found === undefined) return {value: written, token: null}
  return {value: found.fallback ?? UNREAD, token: found.name ?? UNREAD}
}

const channel = (text: string, at: number, width: number): number => {
  const part = text.slice(at, at + width)
  return Number.parseInt(width === 1 ? `${part}${part}` : part, HEX)
}

const hexColor = (text: string, token: string | null): Color | null => {
  const width = text.length === SHORT_HEX ? 1 : 2
  if (text.length !== SHORT_HEX && text.length !== LONG_HEX && text.length !== ALPHA_HEX) return null
  const alpha = text.length === ALPHA_HEX ? channel(text, LONG_HEX, width) / CHANNEL_MAX : OPAQUE
  const color = {
    r: channel(text, 1, width),
    g: channel(text, 1 + width, width),
    b: channel(text, 1 + width + width, width),
    a: alpha,
    token,
  }
  return Number.isFinite(color.r + color.g + color.b) ? color : null
}

const rgbaColor = (text: string, token: string | null): Color | null => {
  const found = RGBA.exec(text)?.groups
  if (found === undefined) return null
  const color = {
    r: Math.round(Number(found.r)),
    g: Math.round(Number(found.g)),
    b: Math.round(Number(found.b)),
    a: found.a === undefined ? OPAQUE : Number(found.a),
    token,
  }
  return Number.isFinite(color.r + color.g + color.b + color.a) ? color : null
}

export const readPaintValue = (written: string, token: string | null): Color | null => {
  const text = written.trim()
  if (text.startsWith('#')) return hexColor(text, token)
  if (text.startsWith('rgb')) return rgbaColor(text, token)
  const keyword = KEYWORDS[text]
  return keyword === undefined ? null : {...keyword, token}
}

const readWrittenColor = (written: string, names: Spelling): Color | null => {
  const bound = readBound(written)
  if (bound.value === UNREAD) return null
  return readPaintValue(bound.value, asTheFileNamesIt(bound.token, names))
}

export type SeenPaint = {readonly saw: boolean; readonly paint: FomPaint | null}

const SAW_NOTHING: SeenPaint = {saw: false, paint: null}

const COULD_NOT_READ_WHAT_IT_SAW: SeenPaint = {saw: true, paint: null}

const PERCENT = 100

const A_GRADIENT_SLOT = /^(?<slot>from|via|to)-\[(?<written>.+)\]$/u

const TOWARDS: Readonly<Record<string, number>> = {r: 0, br: 45, b: 90, bl: 135, l: 180, tl: -135, t: -90, tr: -45}

const A_GRADIENT_DIRECTION = /^bg-(?:gradient|linear)-to-(?<towards>[a-z]{1,2})$/u

const AN_OFFSET = /^(?<percent>\d+(?:\.\d+)?)%$/u

const AT: Readonly<Record<string, number>> = {from: 0, via: PERCENT / 2, to: PERCENT}

const SLOTS: readonly string[] = ['from', 'via', 'to']

type Slot = {readonly color: Color | null; readonly at: number | null; readonly unread: boolean}

const A_SLOT_NOTHING_WAS_READ_FOR: Slot = {color: null, at: null, unread: false}

const A_VALUE_THIS_READER_CANNOT_READ = ''

const AN_ANGLE_NO_DIRECTION_CLASS_STATES = null

const directedBy = (classes: readonly string[]): number | null => {
  for (const word of classes) {
    const towards = A_GRADIENT_DIRECTION.exec(word)?.groups?.towards
    if (towards !== undefined) return TOWARDS[towards] ?? AN_ANGLE_NO_DIRECTION_CLASS_STATES
  }
  return AN_ANGLE_NO_DIRECTION_CLASS_STATES
}

const slotted = (held: Slot, written: string, names: Spelling): Slot => {
  const offset = AN_OFFSET.exec(written)?.groups?.percent
  if (offset !== undefined) return {...held, at: Number(offset)}
  const color = readWrittenColor(written, names)
  return {...held, color, unread: held.unread || color === null}
}

export const readClassGradient = (classes: readonly string[], names: Spelling): SeenPaint => {
  const slots = new Map<string, Slot>()
  for (const word of classes) {
    const found = A_GRADIENT_SLOT.exec(word)?.groups
    if (found === undefined) continue
    const {slot, written} = found
    if (slot === undefined) continue
    const held = slots.get(slot) ?? A_SLOT_NOTHING_WAS_READ_FOR
    slots.set(slot, slotted(held, written ?? A_VALUE_THIS_READER_CANNOT_READ, names))
  }
  if (slots.size === 0) return SAW_NOTHING
  if ([...slots.values()].some((slot) => slot.unread)) return COULD_NOT_READ_WHAT_IT_SAW
  const stops = SLOTS.flatMap((name): readonly FomPaintStop[] => {
    const held = slots.get(name)
    if (held === undefined || held.color === null) return []
    return [{color: held.color, at: held.at ?? AT[name] ?? 0}]
  })
  if (stops.length === 0) return COULD_NOT_READ_WHAT_IT_SAW
  return {saw: true, paint: {layer: 'gradient', kind: 'linear', angle: directedBy(classes), stops}}
}

const A_DATA_URI = /^url\(\s*(?<quote>["']?)data:image\/svg\+xml[^,]*,(?<svg>[\s\S]+)\k<quote>\s*\)$/u

const A_VIEW_BOX = /viewBox=['"]\s*(?<x>[-\d.e]+)\s+(?<y>[-\d.e]+)\s+(?<w>[-\d.e]+)\s+(?<h>[-\d.e]+)\s*['"]/u

export const readViewBox = (markup: string): Box | null => {
  const found = A_VIEW_BOX.exec(markup)?.groups
  if (found === undefined) return null
  const box = {x: Number(found.x), y: Number(found.y), w: Number(found.w), h: Number(found.h)}
  return Number.isFinite(box.x + box.y + box.w + box.h) ? box : null
}

const A_RADIAL_GRADIENT = /<radialGradient\s(?<attributes>[^>]*)>(?<stops>[\s\S]*?)<\/radialGradient>/u

const A_STOP = /<stop\s(?<attributes>[^>]*?)\/?>/gu

const A_MATRIX = /matrix\(\s*(?<parts>[-\d.e\s,]+)\)/u

const readAttribute = (attributes: string, name: string): string | null =>
  new RegExp(`${name}=['"](?<held>[^'"]*)['"]`, 'u').exec(attributes)?.groups?.held ?? null

const readNumber = (attributes: string, name: string): number | null => {
  const held = readAttribute(attributes, name)
  if (held === null) return null
  const read = Number(held)
  return Number.isFinite(read) ? read : null
}

type Matrix = {
  readonly a: number
  readonly b: number
  readonly c: number
  readonly d: number
  readonly e: number
  readonly f: number
}

const IDENTITY: Matrix = {a: 1, b: 0, c: 0, d: 1, e: 0, f: 0}

const MATRIX_PARTS = 6

const readMatrix = (attributes: string): Matrix | null => {
  const written = readAttribute(attributes, 'gradientTransform')
  if (written === null) return IDENTITY
  const parts = A_MATRIX.exec(written)?.groups?.parts
  if (parts === undefined) return null
  const read = parts
    .trim()
    .split(/[\s,]+/u)
    .map(Number)
  if (read.length !== MATRIX_PARTS || read.some((one) => !Number.isFinite(one))) return null
  const [a, b, c, d, e, f] = read
  return {a: a ?? 0, b: b ?? 0, c: c ?? 0, d: d ?? 0, e: e ?? 0, f: f ?? 0}
}

const readStops = (markup: string, names: Spelling): readonly FomPaintStop[] | null => {
  const stops: FomPaintStop[] = []
  for (const found of markup.matchAll(A_STOP)) {
    const attributes = found.groups?.attributes ?? ''
    const written = readAttribute(attributes, 'stop-color')
    const color = written === null ? null : readWrittenColor(written, names)
    const offset = readNumber(attributes, 'offset')
    if (color === null || offset === null) return null
    const opacity = readNumber(attributes, 'stop-opacity')
    stops.push({color: opacity === null ? color : {...color, a: color.a * opacity}, at: offset * PERCENT})
  }
  return stops.length === 0 ? null : stops
}

export const readStyledGradient = (backgroundImage: string, names: Spelling): SeenPaint => {
  const svg = A_DATA_URI.exec(backgroundImage.trim())?.groups?.svg
  if (svg === undefined) return backgroundImage.trim() === '' ? SAW_NOTHING : COULD_NOT_READ_WHAT_IT_SAW
  const found = A_RADIAL_GRADIENT.exec(svg)?.groups
  const box = readViewBox(svg)
  if (found === undefined || box === null) return COULD_NOT_READ_WHAT_IT_SAW
  const width = box.w
  const height = box.h
  const attributes = found.attributes ?? ''
  const matrix = readMatrix(attributes)
  const radius = readNumber(attributes, 'r')
  const stops = readStops(found.stops ?? '', names)
  if (matrix === null || radius === null || stops === null || !(width > 0) || !(height > 0))
    return COULD_NOT_READ_WHAT_IT_SAW
  const cx = readNumber(attributes, 'cx') ?? 0
  const cy = readNumber(attributes, 'cy') ?? 0
  const placed = (x: number, y: number) => ({x: x / width, y: y / height})
  return {
    saw: true,
    paint: {
      layer: 'gradient',
      kind: 'radial',
      center: placed(matrix.a * cx + matrix.c * cy + matrix.e, matrix.b * cx + matrix.d * cy + matrix.f),
      radiusX: placed(matrix.a * radius, matrix.b * radius),
      radiusY: placed(matrix.c * radius, matrix.d * radius),
      stops,
    },
  }
}
