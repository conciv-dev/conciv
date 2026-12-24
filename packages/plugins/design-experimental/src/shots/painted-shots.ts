import {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {FigmaNode, FigmaNodesDocument, FigmaPaint} from '../figma/figma-schema.js'
import type {Box} from '../model/geometry.js'
import {CHANNEL_MAX} from '../model/paint.js'
import {CHANNELS, writePng, type Pixels} from '../raster/raster.js'
import type {Exported} from '../services/design-source.js'
import type {DesignRef} from '../tools/schemas.js'
import {unreachedShot, type Shoot} from './design-shots.js'

const OPAQUE = 1

const NOTHING = 0

const SMALLEST_PICTURE = 1

const MOST_PIXELS = 64_000_000

const THINNEST_LINE = 1

const RED = 0

const GREEN = 1

const BLUE = 2

const ALPHA = 3

const LATE = 'it did not paint the node inside the budget this call gave it'

const TYPES_WITHOUT_A_PAINTABLE_BOX: readonly string[] = [
  'TEXT',
  'VECTOR',
  'LINE',
  'STAR',
  'POLYGON',
  'REGULAR_POLYGON',
  'BOOLEAN_OPERATION',
]

type Extent = {readonly width: number; readonly height: number}

type Ink = {readonly r: number; readonly g: number; readonly b: number; readonly a: number}

type Canvas = {readonly data: Uint8Array; readonly width: number; readonly height: number}

const seen = (drawn: {readonly visible?: boolean | undefined}): boolean => drawn.visible !== false

const solidInk = (paints: readonly FigmaPaint[] | undefined, opacity: number | undefined): Ink | null => {
  const paint = (paints ?? [])
    .filter(seen)
    .find((candidate) => candidate.type === 'SOLID' && candidate.color !== undefined)
  const colour = paint?.color
  if (paint === undefined || colour === undefined) return null
  return {
    r: Math.round(colour.r * CHANNEL_MAX),
    g: Math.round(colour.g * CHANNEL_MAX),
    b: Math.round(colour.b * CHANNEL_MAX),
    a: (paint.opacity ?? colour.a ?? OPAQUE) * (opacity ?? OPAQUE),
  }
}

const overlaid = (input: {readonly canvas: Canvas; readonly at: number; readonly ink: Ink}): void => {
  const {canvas, at, ink} = input
  const under = (canvas.data[at + ALPHA] ?? 0) / CHANNEL_MAX
  const out = ink.a + under * (OPAQUE - ink.a)
  if (out <= NOTHING) return
  const mixed = (channel: number, over: number): number =>
    Math.round((over * ink.a + (canvas.data[at + channel] ?? 0) * under * (OPAQUE - ink.a)) / out)
  canvas.data[at + RED] = mixed(RED, ink.r)
  canvas.data[at + GREEN] = mixed(GREEN, ink.g)
  canvas.data[at + BLUE] = mixed(BLUE, ink.b)
  canvas.data[at + ALPHA] = Math.round(out * CHANNEL_MAX)
}

const painted = (input: {readonly canvas: Canvas; readonly box: Box; readonly ink: Ink}): void => {
  const {canvas, box} = input
  if (box.w <= NOTHING || box.h <= NOTHING) return
  const left = Math.max(Math.round(box.x), 0)
  const top = Math.max(Math.round(box.y), 0)
  const right = Math.min(Math.max(Math.round(box.x + box.w), left + THINNEST_LINE), canvas.width)
  const bottom = Math.min(Math.max(Math.round(box.y + box.h), top + THINNEST_LINE), canvas.height)
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) overlaid({canvas, at: (y * canvas.width + x) * CHANNELS, ink: input.ink})
  }
}

const framed = (input: {
  readonly canvas: Canvas
  readonly box: Box
  readonly ink: Ink
  readonly weight: number
}): void => {
  const {canvas, box, ink, weight} = input
  const sides: readonly Box[] = [
    {x: box.x, y: box.y, w: box.w, h: weight},
    {x: box.x, y: box.y + box.h - weight, w: box.w, h: weight},
    {x: box.x, y: box.y, w: weight, h: box.h},
    {x: box.x + box.w - weight, y: box.y, w: weight, h: box.h},
  ]
  for (const side of sides) painted({canvas, box: side, ink})
}

const scaledBox = (input: {
  readonly node: FigmaNode
  readonly origin: {readonly x: number; readonly y: number}
  readonly scale: number
}): Box | null => {
  const bounds = input.node.absoluteBoundingBox
  if (bounds === undefined || bounds === null) return null
  return {
    x: (bounds.x - input.origin.x) * input.scale,
    y: (bounds.y - input.origin.y) * input.scale,
    w: bounds.width * input.scale,
    h: bounds.height * input.scale,
  }
}

const paintedNode = (input: {
  readonly canvas: Canvas
  readonly node: FigmaNode
  readonly origin: {readonly x: number; readonly y: number}
  readonly scale: number
}): void => {
  const {canvas, node, origin, scale} = input
  if (!seen(node)) return
  const box = scaledBox({node, origin, scale})
  if (box !== null && !TYPES_WITHOUT_A_PAINTABLE_BOX.includes(node.type)) {
    const fill = solidInk(node.fills, node.opacity)
    if (fill !== null) painted({canvas, box, ink: fill})
    const stated = (node.strokeWeight ?? NOTHING) * scale
    const stroke = stated > NOTHING ? solidInk(node.strokes, node.opacity) : null
    if (stroke !== null) framed({canvas, box, ink: stroke, weight: Math.max(stated, THINNEST_LINE)})
  }
  for (const child of node.children ?? []) paintedNode({canvas, node: child, origin, scale})
}

const found = (node: FigmaNode, id: string): FigmaNode | null => {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    const inside = found(child, id)
    if (inside !== null) return inside
  }
  return null
}

const askedNode = (document: FigmaNodesDocument, ref: DesignRef): FigmaNode | null => {
  for (const entry of Object.values(document.nodes)) {
    if (entry === null) continue
    const inside = found(entry.document, ref.node)
    if (inside !== null) return inside
  }
  return null
}

const paintedPixels = (input: {
  readonly node: FigmaNode
  readonly origin: {readonly x: number; readonly y: number}
  readonly scale: number
  readonly size: Extent
}): Pixels => {
  const {width, height} = input.size
  const canvas: Canvas = {data: new Uint8Array(width * height * CHANNELS), width, height}
  paintedNode({canvas, node: input.node, origin: input.origin, scale: input.scale})
  return {width, height, data: canvas.data}
}

const sayNoNode = (ref: DesignRef): string =>
  `the design document holds no node ${ref.node}, so there is no geometry in it to paint`

const sayNoBox = (ref: DesignRef): string =>
  `the design document states no bounding box for node ${ref.node}, so its picture has no size`

const sayTooSmall = (scale: number): string =>
  `at scale ${String(scale)} the node paints to less than one pixel on a side`

const sayTooLarge = (scale: number): string =>
  `at scale ${String(scale)} the node paints to more than the ${String(MOST_PIXELS)} pixels this renderer paints`

const sayBadScale = (scale: number): string => `the scale ${String(scale)} is not a positive number of pixels per point`

export const paintedShoot = (input: {
  readonly door: string
  readonly document: Effect.Effect<FigmaNodesDocument, DesignError>
}): Shoot => {
  const {door, document} = input
  return (asked) => {
    const unreached = (reason: string) => unreachedShot({door, ref: asked.ref, scale: asked.scale, reason})
    if (!Number.isFinite(asked.scale) || asked.scale <= NOTHING) return unreached(sayBadScale(asked.scale))
    return document.pipe(
      Effect.flatMap((read): Effect.Effect<Exported> => {
        const node = askedNode(read, asked.ref)
        if (node === null) return unreached(sayNoNode(asked.ref))
        const origin = node.absoluteBoundingBox
        if (origin === undefined || origin === null) return unreached(sayNoBox(asked.ref))
        const size: Extent = {
          width: Math.round(origin.width * asked.scale),
          height: Math.round(origin.height * asked.scale),
        }
        if (size.width < SMALLEST_PICTURE || size.height < SMALLEST_PICTURE) return unreached(sayTooSmall(asked.scale))
        if (size.width * size.height > MOST_PIXELS) return unreached(sayTooLarge(asked.scale))
        const pixels = paintedPixels({node, origin, scale: asked.scale, size})
        return Effect.succeed({
          shot: {bytes: writePng(pixels), width: pixels.width, height: pixels.height, scale: asked.scale},
        })
      }),
      Effect.catch((cause) => unreached(cause.message)),
      Effect.timeoutOrElse({duration: asked.deadline.ms, orElse: () => unreached(LATE)}),
    )
  }
}
