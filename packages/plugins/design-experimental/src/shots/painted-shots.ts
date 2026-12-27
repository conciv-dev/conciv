import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Result} from 'effect'
import {designErrors, type DesignError} from '../errors/errors.js'
import {refName} from '../figma/figma-api.js'
import type {FigmaNode, FigmaNodesDocument, FigmaPaint, FigmaStyle} from '../figma/figma-schema.js'
import type {Box} from '../model/geometry.js'
import {CHANNEL_MAX} from '../model/paint.js'
import {CHANNELS, writePng, type Pixels} from '../raster/raster.js'
import type {Shot} from '../model/shot.js'
import type {Exported} from '../services/design-source.js'
import type {DesignRef} from '../tools/schemas.js'
import {unreachedShot, type Shoot} from './design-shots.js'

type Photon = typeof import('@silvia-odwyer/photon-node')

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

const DRAWS_ITS_OWN_WORDS = 'TEXT'

const DRAWN_AS_AN_ELLIPSE = 'ELLIPSE'

const PIXELS = 'PIXELS'

const THE_ONE_FACE_THIS_PAINTER_HAS = 'Roboto'

const BAND_PER_SIZE = 0.975

const HALF = 2

const STYLE_BAKED_INTO_THE_FAMILY = /:.*$/u

const WORDS = / +/u

const PARAGRAPHS = /\r?\n/u

const WHOLE = 1

const BOTH_SIDES = 2

const SAMPLES_PER_ROW = 4

const CENTRE_OF_A_SAMPLE = 0.5

const TOP_LEFT = 0

const TOP_RIGHT = 1

const BOTTOM_RIGHT = 2

const BOTTOM_LEFT = 3

const EXAMPLES_PER_KIND = 3

const STROKE_SITS_OUTSIDE_THE_SHAPE = 'OUTSIDE'

const STROKE_STRADDLES_THE_SHAPE = 'CENTER'

const SHAPES_THIS_PAINTER_CANNOT_DRAW: readonly string[] = [
  'VECTOR',
  'LINE',
  'STAR',
  'POLYGON',
  'REGULAR_POLYGON',
  'BOOLEAN_OPERATION',
]

const TYPES_WITHOUT_A_PAINTABLE_BOX: readonly string[] = [DRAWS_ITS_OWN_WORDS, ...SHAPES_THIS_PAINTER_CANNOT_DRAW]

type Extent = {readonly width: number; readonly height: number}

type Ink = {readonly r: number; readonly g: number; readonly b: number; readonly a: number}

type Canvas = {readonly data: Uint8Array; readonly width: number; readonly height: number}

type Face = {
  readonly name: string
  readonly covered: (input: {readonly text: string; readonly size: number; readonly room: Extent}) => Pixels
}

type Substituted = Map<string, number>

type Undrawn = Map<string, string[]>

type Span = {readonly from: number; readonly to: number}

type Outline = (y: number) => Span | null

type Corners = {
  readonly topLeft: number
  readonly topRight: number
  readonly bottomRight: number
  readonly bottomLeft: number
}

type Drawn = {readonly outer: Outline; readonly inset: (by: number) => Outline}

const SQUARE: Corners = {topLeft: NOTHING, topRight: NOTHING, bottomRight: NOTHING, bottomLeft: NOTHING}

const narrowedSpan = (span: Span | null, by: Span | null): Span | null => {
  if (span === null || by === null) return null
  const from = Math.max(span.from, by.from)
  const to = Math.min(span.to, by.to)
  return to <= from ? null : {from, to}
}

const spanWithin = (input: {
  readonly span: Span | null
  readonly clip: Outline | null
  readonly at: number
}): Span | null => (input.clip === null ? input.span : narrowedSpan(input.span, input.clip(input.at)))

const narrowedOutline =
  (clip: Outline | null, by: Outline): Outline =>
  (y) =>
    clip === null ? by(y) : narrowedSpan(by(y), clip(y))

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

const coveredBySpan = (input: {
  readonly coverage: Float32Array
  readonly left: number
  readonly span: Span
  readonly weight: number
}): void => {
  const {coverage, left, span, weight} = input
  const from = Math.max(span.from, left)
  const to = Math.min(span.to, left + coverage.length)
  if (to <= from) return
  for (let x = Math.floor(from); x < Math.ceil(to); x += 1) {
    const covered = Math.min(x + WHOLE, to) - Math.max(x, from)
    if (covered <= NOTHING) continue
    const at = x - left
    coverage[at] = (coverage[at] ?? NOTHING) + covered * weight
  }
}

const coveredRow = (input: {
  readonly coverage: Float32Array
  readonly left: number
  readonly y: number
  readonly outer: Outline
  readonly inner: Outline | null
  readonly clip: Outline | null
}): void => {
  const {coverage, left, outer, inner, clip} = input
  const share = WHOLE / SAMPLES_PER_ROW
  coverage.fill(NOTHING)
  for (let sample = 0; sample < SAMPLES_PER_ROW; sample += 1) {
    const at = input.y + (sample + CENTRE_OF_A_SAMPLE) * share
    const over = spanWithin({span: outer(at), clip, at})
    if (over === null) continue
    coveredBySpan({coverage, left, span: over, weight: share})
    const under = inner === null ? null : spanWithin({span: inner(at), clip, at})
    if (under !== null) coveredBySpan({coverage, left, span: under, weight: -share})
  }
}

const paintedRow = (input: {
  readonly canvas: Canvas
  readonly coverage: Float32Array
  readonly left: number
  readonly y: number
  readonly ink: Ink
}): void => {
  const {canvas, coverage, ink} = input
  const start = input.y * canvas.width + input.left
  for (let at = 0; at < coverage.length; at += 1) {
    const covered = Math.min(Math.max(coverage[at] ?? NOTHING, NOTHING), WHOLE)
    if (covered <= NOTHING) continue
    overlaid({canvas, at: (start + at) * CHANNELS, ink: {...ink, a: ink.a * covered}})
  }
}

const outlined = (input: {
  readonly canvas: Canvas
  readonly box: Box
  readonly ink: Ink
  readonly outer: Outline
  readonly inner: Outline | null
  readonly clip: Outline | null
}): void => {
  const {canvas, box, ink, outer, inner, clip} = input
  const left = Math.max(Math.floor(box.x), 0)
  const right = Math.min(Math.ceil(box.x + box.w), canvas.width)
  const top = Math.max(Math.floor(box.y), 0)
  const bottom = Math.min(Math.ceil(box.y + box.h), canvas.height)
  if (right <= left || bottom <= top) return
  const coverage = new Float32Array(right - left)
  for (let y = top; y < bottom; y += 1) {
    coveredRow({coverage, left, y, outer, inner, clip})
    paintedRow({canvas, coverage, left, y, ink})
  }
}

const ellipseOutline = (box: Box): Outline => {
  const rx = box.w / BOTH_SIDES
  const ry = box.h / BOTH_SIDES
  const cx = box.x + rx
  const cy = box.y + ry
  return (y) => {
    if (rx <= NOTHING || ry <= NOTHING) return null
    const away = (y - cy) / ry
    if (away <= -WHOLE || away >= WHOLE) return null
    const reach = rx * Math.sqrt(WHOLE - away * away)
    return {from: cx - reach, to: cx + reach}
  }
}

const cornerInset = (radius: number, into: number): number =>
  radius <= NOTHING ? NOTHING : radius - Math.sqrt(Math.max(radius * radius - into * into, NOTHING))

const roundedOutline =
  (box: Box, corners: Corners): Outline =>
  (y) => {
    if (box.w <= NOTHING || box.h <= NOTHING || y <= box.y || y >= box.y + box.h) return null
    const fromTop = y - box.y
    const fromBottom = box.y + box.h - y
    const sideInset = (top: number, bottom: number): number => {
      if (fromTop < top) return cornerInset(top, top - fromTop)
      if (fromBottom < bottom) return cornerInset(bottom, bottom - fromBottom)
      return NOTHING
    }
    const from = box.x + sideInset(corners.topLeft, corners.bottomLeft)
    const to = box.x + box.w - sideInset(corners.topRight, corners.bottomRight)
    return to <= from ? null : {from, to}
  }

const roomFor = (side: number, pair: number): number => (pair <= NOTHING ? Number.POSITIVE_INFINITY : side / pair)

const cornersThatFit = (corners: Corners, box: Box): Corners => {
  const factor = Math.min(
    WHOLE,
    roomFor(box.w, corners.topLeft + corners.topRight),
    roomFor(box.w, corners.bottomLeft + corners.bottomRight),
    roomFor(box.h, corners.topLeft + corners.bottomLeft),
    roomFor(box.h, corners.topRight + corners.bottomRight),
  )
  return factor >= WHOLE
    ? corners
    : {
        topLeft: corners.topLeft * factor,
        topRight: corners.topRight * factor,
        bottomRight: corners.bottomRight * factor,
        bottomLeft: corners.bottomLeft * factor,
      }
}

const insetBox = (box: Box, by: number): Box => ({
  x: box.x + by,
  y: box.y + by,
  w: box.w - by * BOTH_SIDES,
  h: box.h - by * BOTH_SIDES,
})

const insetCorners = (corners: Corners, by: number): Corners => ({
  topLeft: Math.max(corners.topLeft - by, NOTHING),
  topRight: Math.max(corners.topRight - by, NOTHING),
  bottomRight: Math.max(corners.bottomRight - by, NOTHING),
  bottomLeft: Math.max(corners.bottomLeft - by, NOTHING),
})

const statedCorners = (node: FigmaNode, scale: number): Corners | null => {
  const each = node.rectangleCornerRadii
  const every = node.cornerRadius ?? NOTHING
  const read = (at: number): number => Math.max((each?.[at] ?? every) * scale, NOTHING)
  const corners: Corners = {
    topLeft: read(TOP_LEFT),
    topRight: read(TOP_RIGHT),
    bottomRight: read(BOTTOM_RIGHT),
    bottomLeft: read(BOTTOM_LEFT),
  }
  const rounded = corners.topLeft + corners.topRight + corners.bottomRight + corners.bottomLeft
  return rounded > NOTHING && Number.isFinite(rounded) ? corners : null
}

const drawnShape = (input: {readonly node: FigmaNode; readonly box: Box; readonly scale: number}): Drawn | null => {
  const {node, box} = input
  if (node.type === DRAWN_AS_AN_ELLIPSE)
    return {outer: ellipseOutline(box), inset: (by) => ellipseOutline(insetBox(box, by))}
  const corners = statedCorners(node, input.scale)
  if (corners === null) return null
  return {
    outer: roundedOutline(box, cornersThatFit(corners, box)),
    inset: (by) => {
      const inner = insetBox(box, by)
      return roundedOutline(inner, cornersThatFit(insetCorners(corners, by), inner))
    },
  }
}

const squareShape = (box: Box): Drawn => ({
  outer: roundedOutline(box, SQUARE),
  inset: (by) => roundedOutline(insetBox(box, by), SQUARE),
})

const clippingOutline = (input: {readonly node: FigmaNode; readonly box: Box; readonly scale: number}): Outline =>
  drawnShape(input)?.outer ?? roundedOutline(input.box, SQUARE)

const readFace = (photon: Photon): Face => ({
  name: THE_ONE_FACE_THIS_PAINTER_HAS,
  covered: ({text, size, room}) => {
    const drawn = new photon.PhotonImage(new Uint8Array(room.width * room.height * CHANNELS), room.width, room.height)
    photon.draw_text(drawn, text, 0, 0, size)
    const data = drawn.get_raw_pixels()
    drawn.free()
    return {width: room.width, height: room.height, data}
  },
})

const loadFace = Effect.map(
  Effect.tryPromise({
    try: (): Promise<Photon> => import('@silvia-odwyer/photon-node'),
    catch: (cause) => designErrors.IMAGE_UNREADABLE({file: '@silvia-odwyer/photon-node', detail: String(cause)}),
  }),
  readFace,
)

const bandHeight = (size: number): number => Math.max(Math.ceil(size * BAND_PER_SIZE), SMALLEST_PICTURE)

const inkedTo = (drawn: Pixels): number => {
  for (let x = drawn.width - THINNEST_LINE; x >= 0; x -= 1) {
    for (let y = 0; y < drawn.height; y += 1) {
      if ((drawn.data[(y * drawn.width + x) * CHANNELS + ALPHA] ?? NOTHING) > NOTHING) return x + 1
    }
  }
  return NOTHING
}

const wrapped = (input: {
  readonly face: Face
  readonly text: string
  readonly size: number
  readonly width: number
}): readonly string[] => {
  const room: Extent = {
    width: Math.max(Math.ceil(input.width + input.size), SMALLEST_PICTURE),
    height: bandHeight(input.size),
  }
  const fits = (text: string): boolean => inkedTo(input.face.covered({text, size: input.size, room})) <= input.width
  const lines: string[] = []
  for (const paragraph of input.text.split(PARAGRAPHS)) {
    let line = ''
    for (const word of paragraph.split(WORDS)) {
      const grown = line === '' ? word : `${line} ${word}`
      if (line !== '' && !fits(grown)) {
        lines.push(line)
        line = word
        continue
      }
      line = grown
    }
    lines.push(line)
  }
  return lines
}

const rowWithin = (input: {
  readonly clip: Outline | null
  readonly y: number
  readonly left: number
  readonly right: number
}): Span | null => {
  const {left, right} = input
  if (input.clip === null) return {from: left, to: right}
  const kept = input.clip(input.y + CENTRE_OF_A_SAMPLE)
  if (kept === null) return null
  const from = Math.max(left, Math.round(kept.from))
  const to = Math.min(right, Math.round(kept.to))
  return to <= from ? null : {from, to}
}

const inkedRow = (input: {
  readonly canvas: Canvas
  readonly drawn: Pixels
  readonly y: number
  readonly onY: number
  readonly fromX: number
  readonly row: Span
  readonly ink: Ink
}): void => {
  const {canvas, drawn, row, ink} = input
  for (let x = 0; x < drawn.width; x += 1) {
    const onX = input.fromX + x
    if (onX < row.from || onX >= row.to) continue
    const covered = drawn.data[(input.y * drawn.width + x) * CHANNELS + ALPHA] ?? NOTHING
    if (covered === NOTHING) continue
    overlaid({
      canvas,
      at: (input.onY * canvas.width + onX) * CHANNELS,
      ink: {...ink, a: ink.a * (covered / CHANNEL_MAX)},
    })
  }
}

const inked = (input: {
  readonly canvas: Canvas
  readonly drawn: Pixels
  readonly at: {readonly x: number; readonly y: number}
  readonly within: Box
  readonly ink: Ink
  readonly clip: Outline | null
}): void => {
  const {canvas, drawn, within, clip} = input
  const left = Math.max(Math.round(within.x), 0)
  const top = Math.max(Math.round(within.y), 0)
  const right = Math.min(Math.round(within.x + within.w), canvas.width)
  const bottom = Math.min(Math.round(within.y + within.h), canvas.height)
  const fromX = Math.round(input.at.x)
  const fromY = Math.round(input.at.y)
  for (let y = 0; y < drawn.height; y += 1) {
    const onY = fromY + y
    if (onY < top || onY >= bottom) continue
    const row = rowWithin({clip, y: onY, left, right})
    if (row === null) continue
    inkedRow({canvas, drawn, y, onY, fromX, row, ink: input.ink})
  }
}

const statedFamily = (style: FigmaStyle): string | null => {
  const written = (style.fontFamily ?? '').trim()
  return written === '' ? null : written
}

const namesTheSameFace = (stated: string, face: string): boolean =>
  stated.replace(STYLE_BAKED_INTO_THE_FAMILY, '').trim().toLowerCase() === face.toLowerCase()

const statedLineHeight = (style: FigmaStyle, size: number): number =>
  style.lineHeightUnit === PIXELS ? (style.lineHeightPx ?? size) : size

type Setting = {readonly size: number; readonly lineHeight: number; readonly ink: Ink; readonly said: string}

const readSetting = (node: FigmaNode, scale: number): Setting | null => {
  const style = node.style
  const said = node.characters ?? ''
  const ink = solidInk(node.fills, node.opacity)
  if (style === undefined || said === '' || ink === null) return null
  const stated = style.fontSize ?? NOTHING
  const size = stated * scale
  const lineHeight = statedLineHeight(style, stated) * scale
  const drawable = (length: number): boolean => Number.isFinite(length) && length > NOTHING
  return drawable(size) && drawable(lineHeight) ? {size, lineHeight, ink, said} : null
}

const noteTheFace = (input: {
  readonly node: FigmaNode
  readonly face: Face
  readonly substituted: Substituted
}): void => {
  const style = input.node.style
  const family = style === undefined ? null : statedFamily(style)
  if (family === null || namesTheSameFace(family, input.face.name)) return
  input.substituted.set(family, (input.substituted.get(family) ?? NOTHING) + 1)
}

const nodeName = (node: FigmaNode): string => (node.name.trim() === '' ? node.id : node.name)

const noteTheShape = (input: {readonly node: FigmaNode; readonly undrawn: Undrawn}): void => {
  const held = input.undrawn.get(input.node.type) ?? []
  held.push(nodeName(input.node))
  input.undrawn.set(input.node.type, held)
}

const paintedWords = (input: {
  readonly canvas: Canvas
  readonly node: FigmaNode
  readonly box: Box
  readonly scale: number
  readonly face: Face
  readonly substituted: Substituted
  readonly clip: Outline | null
}): void => {
  const {node, box, face} = input
  const setting = readSetting(node, input.scale)
  if (setting === null) return
  const {size, lineHeight, ink} = setting
  const lines = wrapped({face, text: setting.said, size, width: box.w})
  if (lines.every((line) => line === '')) return
  const band = bandHeight(size)
  const room: Extent = {width: Math.max(Math.ceil(box.w + size), SMALLEST_PICTURE), height: band}
  lines.forEach((line, at) => {
    if (line === '') return
    inked({
      canvas: input.canvas,
      drawn: face.covered({text: line, size, room}),
      at: {x: box.x, y: box.y + at * lineHeight + (lineHeight - band) / HALF},
      within: box,
      ink,
      clip: input.clip,
    })
  })
  noteTheFace({node, face, substituted: input.substituted})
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

const reachesOutside = (node: FigmaNode, weight: number): number => {
  if (node.strokeAlign === STROKE_SITS_OUTSIDE_THE_SHAPE) return weight
  return node.strokeAlign === STROKE_STRADDLES_THE_SHAPE ? weight / BOTH_SIDES : NOTHING
}

const paintedShape = (input: {
  readonly canvas: Canvas
  readonly node: FigmaNode
  readonly box: Box
  readonly scale: number
  readonly clip: Outline | null
}): void => {
  const {canvas, node, box, clip} = input
  const fill = solidInk(node.fills, node.opacity)
  const stated = (node.strokeWeight ?? NOTHING) * input.scale
  const stroke = stated > NOTHING ? solidInk(node.strokes, node.opacity) : null
  const weight = Math.max(stated, THINNEST_LINE)
  const outside = reachesOutside(node, weight)
  const around = insetBox(box, -outside)
  const drawn = drawnShape({node, box, scale: input.scale}) ?? (clip === null ? null : squareShape(box))
  if (drawn === null) {
    if (fill !== null) painted({canvas, box, ink: fill})
    if (stroke !== null) framed({canvas, box: around, ink: stroke, weight})
    return
  }
  if (fill !== null) outlined({canvas, box, ink: fill, outer: drawn.outer, inner: null, clip})
  if (stroke !== null)
    outlined({
      canvas,
      box: around,
      ink: stroke,
      outer: drawn.inset(-outside),
      inner: drawn.inset(weight - outside),
      clip,
    })
}

const paintedNode = (input: {
  readonly canvas: Canvas
  readonly node: FigmaNode
  readonly origin: {readonly x: number; readonly y: number}
  readonly scale: number
  readonly face: Face | null
  readonly substituted: Substituted
  readonly undrawn: Undrawn
  readonly clip: Outline | null
}): void => {
  const {canvas, node, origin, scale, face, substituted, undrawn, clip} = input
  if (!seen(node)) return
  const box = scaledBox({node, origin, scale})
  const unoutlinable = SHAPES_THIS_PAINTER_CANNOT_DRAW.includes(node.type)
  if (box !== null && !TYPES_WITHOUT_A_PAINTABLE_BOX.includes(node.type)) paintedShape({canvas, node, box, scale, clip})
  if (box !== null && unoutlinable) noteTheShape({node, undrawn})
  if (box !== null && face !== null && node.type === DRAWS_ITS_OWN_WORDS)
    paintedWords({canvas, node, box, scale, face, substituted, clip})
  if (unoutlinable) return
  const inside =
    box !== null && node.clipsContent === true ? narrowedOutline(clip, clippingOutline({node, box, scale})) : clip
  for (const child of node.children ?? [])
    paintedNode({canvas, node: child, origin, scale, face, substituted, undrawn, clip: inside})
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
  readonly face: Face | null
  readonly substituted: Substituted
  readonly undrawn: Undrawn
}): Pixels => {
  const {width, height} = input.size
  const canvas: Canvas = {data: new Uint8Array(width * height * CHANNELS), width, height}
  paintedNode({
    canvas,
    node: input.node,
    origin: input.origin,
    scale: input.scale,
    face: input.face,
    substituted: input.substituted,
    undrawn: input.undrawn,
    clip: null,
  })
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

const saidUndrawn = (input: {
  readonly designSource: string
  readonly ref: DesignRef
  readonly scale: number
  readonly undrawn: Undrawn
}): Effect.Effect<void> => {
  if (input.undrawn.size === NOTHING) return Effect.void
  return Log.warn(
    'design painted a design node without the shape kinds its painter cannot outline, so every node of those kinds is missing from this picture and its pixels there are no evidence about what the page draws',
    {
      designSource: input.designSource,
      ref: refName(input.ref),
      scale: input.scale,
      kinds: [...input.undrawn].map(([kind, names]) => ({
        kind,
        nodes: names.length,
        examples: names.slice(NOTHING, EXAMPLES_PER_KIND),
      })),
    },
  )
}

const saidSubstituted = (input: {
  readonly designSource: string
  readonly ref: DesignRef
  readonly scale: number
  readonly face: string
  readonly substituted: Substituted
}): Effect.Effect<void> => {
  if (input.substituted.size === NOTHING) return Effect.void
  return Log.warn(
    'design painted the words of a design node in the one face its painter has rather than in the face the design states, so the glyph shapes in this picture are the painter\u2019s own and are no evidence about the glyphs the page draws',
    {
      designSource: input.designSource,
      ref: refName(input.ref),
      scale: input.scale,
      drewIn: input.face,
      states: [...input.substituted.keys()],
      nodes: [...input.substituted.values()].reduce((held, count) => held + count, NOTHING),
    },
  )
}

const saidAsPainted = (input: {
  readonly designSource: string
  readonly ref: DesignRef
  readonly scale: number
  readonly face: string
  readonly substituted: Substituted
  readonly undrawn: Undrawn
  readonly shot: Omit<Shot, 'producer'>
}): Effect.Effect<Exported> =>
  Effect.as(Effect.andThen(saidSubstituted(input), saidUndrawn(input)), {
    shot: {...input.shot, producer: {kind: 'painted', designSource: input.designSource}},
  } satisfies Exported)

const saidUnpainted = (input: {
  readonly designSource: string
  readonly ref: DesignRef
  readonly scale: number
  readonly reason: string
}): Effect.Effect<void> =>
  Log.warn(
    'design painted a design node without the words its text nodes state, because the painter could not load the one face it draws glyphs with, so every text node of this picture is blank where the page draws its words',
    {designSource: input.designSource, ref: refName(input.ref), scale: input.scale, reason: input.reason},
  )

export const paintedShoot = (input: {
  readonly designSource: string
  readonly document: Effect.Effect<FigmaNodesDocument, DesignError>
}): Shoot => {
  const {designSource, document} = input
  return (asked) => {
    const unreached = (reason: string) => unreachedShot({designSource, ref: asked.ref, scale: asked.scale, reason})
    if (!Number.isFinite(asked.scale) || asked.scale <= NOTHING) return unreached(sayBadScale(asked.scale))
    const drawing = Effect.flatMap(Effect.result(loadFace), (loaded) =>
      Result.isFailure(loaded)
        ? Effect.as(
            saidUnpainted({designSource, ref: asked.ref, scale: asked.scale, reason: loaded.failure.message}),
            null,
          )
        : Effect.succeed(loaded.success),
    )
    return drawing.pipe(
      Effect.flatMap((face) =>
        document.pipe(
          Effect.flatMap((read): Effect.Effect<Exported> => {
            const node = askedNode(read, asked.ref)
            if (node === null) return unreached(sayNoNode(asked.ref))
            const origin = node.absoluteBoundingBox
            if (origin === undefined || origin === null) return unreached(sayNoBox(asked.ref))
            const size: Extent = {
              width: Math.round(origin.width * asked.scale),
              height: Math.round(origin.height * asked.scale),
            }
            if (size.width < SMALLEST_PICTURE || size.height < SMALLEST_PICTURE)
              return unreached(sayTooSmall(asked.scale))
            if (size.width * size.height > MOST_PIXELS) return unreached(sayTooLarge(asked.scale))
            const substituted: Substituted = new Map()
            const undrawn: Undrawn = new Map()
            const pixels = paintedPixels({node, origin, scale: asked.scale, size, face, substituted, undrawn})
            return saidAsPainted({
              designSource,
              ref: asked.ref,
              scale: asked.scale,
              face: face?.name ?? THE_ONE_FACE_THIS_PAINTER_HAS,
              substituted,
              undrawn,
              shot: {bytes: writePng(pixels), width: pixels.width, height: pixels.height, scale: asked.scale},
            })
          }),
          Effect.catch((cause) => unreached(cause.message)),
        ),
      ),
      Effect.timeoutOrElse({duration: asked.deadline.ms, orElse: () => unreached(LATE)}),
    )
  }
}
