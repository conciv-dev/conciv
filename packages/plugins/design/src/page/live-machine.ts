export * as LiveMachine from './live-machine.js'
import type {Box} from '../model/design.js'
import type {Glyph, Live} from '../model/live.js'
import {CascadeMachine} from './cascade-machine.js'
import type {Clip, RawElement, RawField, RawGlyphs} from './raw.js'
import {StylesMachine} from './styles-machine.js'

export type Size = {readonly width: number; readonly height: number}

export type InstanceStamp = {readonly path: string; readonly instance: string}

type Walk = {
  readonly plan: CascadeMachine.Plan
  readonly size: Size
  readonly glyphHalo: number
  readonly repeated: readonly string[]
  readonly above: string | null
}

const PLACEHOLDER_KINDS = ['icon', 'logo', 'image', 'avatar']
const DATA_URL = 'data:'
const SCROLL_SLACK = 2
const SITE_ORDINAL_SEPARATOR = '/'

export function nodeKey(element: RawElement): string | null {
  if (element.key !== null) return element.key
  return element.site === null ? null : `${element.site}${SITE_ORDINAL_SEPARATOR}${element.siteOrdinal}`
}

export function liveTree(input: {root: RawElement; plan: CascadeMachine.Plan; size: Size; glyphHalo: number}): {
  root: Live
  stamps: InstanceStamp[]
} {
  const keys = walkRaw(input.root).flatMap((element) => nodeKey(element) ?? [])
  const repeated = keys.filter((key, index) => keys.indexOf(key) !== index)
  const stamps: InstanceStamp[] = []
  const walk: Walk = {plan: input.plan, size: input.size, glyphHalo: input.glyphHalo, repeated, above: null}
  const root = liveNode(input.root, walk, stamps)
  return {root, stamps}
}

function walkRaw(element: RawElement): RawElement[] {
  return [element, ...element.children.flatMap(walkRaw)]
}

function liveNode(element: RawElement, walk: Walk, stamps: InstanceStamp[]): Live {
  const key = nodeKey(element)
  const instance = instanceStamp(element, walk)
  if (instance !== null && instance !== element.instance) stamps.push({path: element.path, instance})
  const below: Walk = element.key === null ? walk : {...walk, above: instance ?? element.key}
  return {
    source: null,
    site: element.site ?? element.inheritedSite,
    key,
    instance,
    tag: element.tag,
    text: element.placeheld ?? element.ownText.trim(),
    hints: [...element.classes, ...(element.label === null ? [] : [element.label])],
    path: element.path,
    role: element.role,
    placeholder: PLACEHOLDER_KINDS.find((kind) => kind === element.placeholderKind) ?? null,
    drawn: drawn(element),
    box: clipped(element.rect, walk.size),
    bounds: pageBox(element.rect, element.scroll),
    scrolls: element.scrollWidth > element.clientWidth + SCROLL_SLACK,
    textBox: textBox(element),
    glyphs: [...element.glyphs.flatMap((glyphs) => textGlyph(glyphs, walk)), ...element.fields.map(placeholderGlyph)],
    columns: StylesMachine.columns(element.style.display, element.style.gridTemplateColumns),
    styles: StylesMachine.liveStyles({element, plan: walk.plan}),
    children: element.children.map((child) => liveNode(child, below, stamps)),
  }
}

function instanceStamp(element: RawElement, walk: Walk): string | null {
  const key = nodeKey(element)
  if (key === null) return null
  if (!walk.repeated.includes(key)) return element.key === null ? key : null
  if (element.instance !== null && element.instance !== key) return element.instance
  const prefix = walk.above === null ? '' : `${walk.above}/`
  return `${prefix}${key}/${listKey(element.fiber) ?? String(element.position)}`
}

export function listKey(fiber: unknown): string | null {
  const fields = record(fiber)
  if (Object.keys(fields).length === 0) return null
  if (typeof fields.key === 'string') return fields.key
  const parent = record(fields.return)
  if (Object.keys(parent).length === 0 || typeof parent.type === 'string') return String(fiberIndex(fields))
  return listKey(parent)
}

function fiberIndex(fiber: Readonly<Record<string, unknown>>): number {
  return typeof fiber.index === 'number' ? fiber.index : 0
}

function record(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {}
}

function drawn(element: RawElement): boolean {
  if (element.tag === 'svg') return element.drawnShape
  if (element.tag === 'img') return element.src.startsWith(DATA_URL)
  return element.tag === 'canvas'
}

export function clipped(rect: Box, size: Size): Box {
  const left = Math.max(0, Math.round(rect.x))
  const top = Math.max(0, Math.round(rect.y))
  const right = Math.min(size.width, Math.round(rect.x + rect.w))
  const bottom = Math.min(size.height, Math.round(rect.y + rect.h))
  return {x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, bottom - top)}
}

function pageBox(rect: Box, scroll: {readonly x: number; readonly y: number}): Box {
  return {x: rect.x + scroll.x, y: rect.y + scroll.y, w: rect.w, h: rect.h}
}

function textBox(element: RawElement): Box | null {
  if (element.textRects.length === 0) return null
  const left = Math.min(...element.textRects.map((rect) => rect.x))
  const top = Math.min(...element.textRects.map((rect) => rect.y))
  const right = Math.max(...element.textRects.map((rect) => rect.x + rect.w))
  const bottom = Math.max(...element.textRects.map((rect) => rect.y + rect.h))
  return pageBox({x: left, y: top, w: right - left, h: bottom - top}, element.scroll)
}

function clipBounds(clips: readonly Clip[], bounds: Box): Box {
  return clips.reduce((narrowed, clip) => {
    const horizontal = clip.overflowX !== 'visible'
    const vertical = clip.overflowY !== 'visible'
    const left = horizontal ? Math.max(narrowed.x, Math.floor(clip.rect.x)) : narrowed.x
    const top = vertical ? Math.max(narrowed.y, Math.floor(clip.rect.y)) : narrowed.y
    const right = horizontal
      ? Math.min(narrowed.x + narrowed.w, Math.ceil(clip.rect.x + clip.rect.w))
      : narrowed.x + narrowed.w
    const bottom = vertical
      ? Math.min(narrowed.y + narrowed.h, Math.ceil(clip.rect.y + clip.rect.h))
      : narrowed.y + narrowed.h
    return {x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, bottom - top)}
  }, bounds)
}

function textGlyph(glyphs: RawGlyphs, walk: Walk): Glyph[] {
  const bounds = clipBounds(glyphs.clips, {x: 0, y: 0, w: walk.size.width, h: Number.POSITIVE_INFINITY})
  const boxes = glyphs.rects.flatMap((rect) => glyphBox(rect, bounds, walk.glyphHalo) ?? [])
  return boxes.length === 0 ? [] : [{text: glyphs.text, boxes}]
}

function glyphBox(rect: Box, bounds: Box, halo: number): Box | null {
  const left = Math.max(bounds.x, Math.floor(rect.x) - halo)
  const top = Math.max(bounds.y, Math.floor(rect.y) - halo)
  const right = Math.min(bounds.x + bounds.w, Math.ceil(rect.x + rect.w) + halo)
  const bottom = Math.min(bounds.y + bounds.h, Math.ceil(rect.y + rect.h) + halo)
  if (right <= left || bottom <= top) return null
  return {x: left, y: top, w: right - left, h: bottom - top}
}

function placeholderGlyph(field: RawField): Glyph {
  const box = {
    x: Math.ceil(field.rect.x + field.clientLeft),
    y: Math.ceil(field.rect.y + field.clientTop),
    w: Math.floor(field.clientWidth),
    h: Math.floor(field.clientHeight),
  }
  return {text: field.placeholder, boxes: [box]}
}
