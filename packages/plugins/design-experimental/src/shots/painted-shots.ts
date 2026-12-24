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

const PIXELS = 'PIXELS'

const THE_ONE_FACE_THIS_PAINTER_HAS = 'Roboto'

const BAND_PER_SIZE = 0.975

const HALF = 2

const STYLE_BAKED_INTO_THE_FAMILY = /:.*$/u

const WORDS = / +/u

const PARAGRAPHS = /\r?\n/u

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

type Face = {
  readonly name: string
  readonly covered: (input: {readonly text: string; readonly size: number; readonly room: Extent}) => Pixels
}

type Substituted = Map<string, number>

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

const inked = (input: {
  readonly canvas: Canvas
  readonly drawn: Pixels
  readonly at: {readonly x: number; readonly y: number}
  readonly within: Box
  readonly ink: Ink
}): void => {
  const {canvas, drawn, within} = input
  const left = Math.max(Math.round(within.x), 0)
  const top = Math.max(Math.round(within.y), 0)
  const right = Math.min(Math.round(within.x + within.w), canvas.width)
  const bottom = Math.min(Math.round(within.y + within.h), canvas.height)
  const fromX = Math.round(input.at.x)
  const fromY = Math.round(input.at.y)
  for (let y = 0; y < drawn.height; y += 1) {
    const onY = fromY + y
    if (onY < top || onY >= bottom) continue
    for (let x = 0; x < drawn.width; x += 1) {
      const onX = fromX + x
      if (onX < left || onX >= right) continue
      const covered = drawn.data[(y * drawn.width + x) * CHANNELS + ALPHA] ?? NOTHING
      if (covered === NOTHING) continue
      overlaid({
        canvas,
        at: (onY * canvas.width + onX) * CHANNELS,
        ink: {...input.ink, a: input.ink.a * (covered / CHANNEL_MAX)},
      })
    }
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

const paintedWords = (input: {
  readonly canvas: Canvas
  readonly node: FigmaNode
  readonly box: Box
  readonly scale: number
  readonly face: Face
  readonly substituted: Substituted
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

const paintedNode = (input: {
  readonly canvas: Canvas
  readonly node: FigmaNode
  readonly origin: {readonly x: number; readonly y: number}
  readonly scale: number
  readonly face: Face | null
  readonly substituted: Substituted
}): void => {
  const {canvas, node, origin, scale, face, substituted} = input
  if (!seen(node)) return
  const box = scaledBox({node, origin, scale})
  if (box !== null && !TYPES_WITHOUT_A_PAINTABLE_BOX.includes(node.type)) {
    const fill = solidInk(node.fills, node.opacity)
    if (fill !== null) painted({canvas, box, ink: fill})
    const stated = (node.strokeWeight ?? NOTHING) * scale
    const stroke = stated > NOTHING ? solidInk(node.strokes, node.opacity) : null
    if (stroke !== null) framed({canvas, box, ink: stroke, weight: Math.max(stated, THINNEST_LINE)})
  }
  if (box !== null && face !== null && node.type === DRAWS_ITS_OWN_WORDS)
    paintedWords({canvas, node, box, scale, face, substituted})
  for (const child of node.children ?? []) paintedNode({canvas, node: child, origin, scale, face, substituted})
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

const saidAsPainted = (input: {
  readonly door: string
  readonly ref: DesignRef
  readonly scale: number
  readonly face: string
  readonly substituted: Substituted
  readonly shot: Shot
}): Effect.Effect<Exported> => {
  const said: Exported = {shot: input.shot}
  if (input.substituted.size === NOTHING) return Effect.succeed(said)
  return Effect.as(
    Log.warn(
      'design painted the words of a design node in the one face its painter has rather than in the face the design states, so the glyph shapes in this picture are the painter\u2019s own and are no evidence about the glyphs the page draws',
      {
        door: input.door,
        ref: refName(input.ref),
        scale: input.scale,
        drewIn: input.face,
        states: [...input.substituted.keys()],
        nodes: [...input.substituted.values()].reduce((held, count) => held + count, NOTHING),
      },
    ),
    said,
  )
}

const saidUnpainted = (input: {
  readonly door: string
  readonly ref: DesignRef
  readonly scale: number
  readonly reason: string
}): Effect.Effect<void> =>
  Log.warn(
    'design painted a design node without the words its text nodes state, because the painter could not load the one face it draws glyphs with, so every text node of this picture is blank where the page draws its words',
    {door: input.door, ref: refName(input.ref), scale: input.scale, reason: input.reason},
  )

export const paintedShoot = (input: {
  readonly door: string
  readonly document: Effect.Effect<FigmaNodesDocument, DesignError>
}): Shoot => {
  const {door, document} = input
  return (asked) => {
    const unreached = (reason: string) => unreachedShot({door, ref: asked.ref, scale: asked.scale, reason})
    if (!Number.isFinite(asked.scale) || asked.scale <= NOTHING) return unreached(sayBadScale(asked.scale))
    const drawing = Effect.flatMap(Effect.result(loadFace), (loaded) =>
      Result.isFailure(loaded)
        ? Effect.as(saidUnpainted({door, ref: asked.ref, scale: asked.scale, reason: loaded.failure.message}), null)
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
            const pixels = paintedPixels({node, origin, scale: asked.scale, size, face, substituted})
            return saidAsPainted({
              door,
              ref: asked.ref,
              scale: asked.scale,
              face: face?.name ?? THE_ONE_FACE_THIS_PAINTER_HAS,
              substituted,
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
