import {readFile} from 'node:fs/promises'
import {Effect} from 'effect'
import {designErrors, type DesignError} from '../../src/errors/errors.js'
import {readNodesDocument, refName} from '../../src/figma/figma-api.js'
import type {FigmaNode, FigmaNodesDocument, FigmaPaint} from '../../src/figma/figma-schema.js'
import {pickFrame, readFomTree} from '../../src/figma/fom-reader.js'
import type {Box} from '../../src/model/geometry.js'
import type {FomNode} from '../../src/model/nodes.js'
import {JUST_READ, keepServed, type Served, type Tree} from '../../src/model/tree.js'
import {CHANNEL_MAX} from '../../src/model/paint.js'
import {CHANNELS, writePng, type Pixels} from '../../src/raster/raster.js'
import type {DesignSource, Exported} from '../../src/services/design-source.js'
import {unreachedShot} from '../../src/shots/design-shots.js'
import type {DesignRef} from '../../src/tools/schemas.js'

const FIXTURE = new URL('../fixtures/figma/pricing.json', import.meta.url)

const FIXTURE_FILE = 'test/fixtures/figma/pricing.json'

export const FIXTURE_DOOR = 'the recorded Figma fixture'

const FIXTURE_READ: Served = {door: FIXTURE_DOOR, read: 'fresh', age: JUST_READ}

const PASTED = 'the pasted design'

const PASTED_REF: DesignRef = {file: PASTED, node: ''}

const OPAQUE = 1

const NOTHING = 0

const SMALLEST_PICTURE = 1

const MOST_PIXELS = 64_000_000

const THINNEST_LINE = 1

const RED = 0

const GREEN = 1

const BLUE = 2

const ALPHA = 3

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

const readDetail = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const readFixtureJson = async (): Promise<unknown> => JSON.parse(await readFile(FIXTURE, 'utf8'))

const fixtureBody = (ref: DesignRef): Effect.Effect<unknown, DesignError> =>
  Effect.tryPromise({
    try: readFixtureJson,
    catch: (cause) => designErrors.SOURCE_UNREACHABLE({ref: `${refName(ref)}: ${readDetail(cause)}`}),
  })

const grown = (input: {
  readonly document: FigmaNodesDocument
  readonly ref: DesignRef
  readonly file: string
}): Effect.Effect<Tree<FomNode>, DesignError> => {
  const frame = pickFrame(input.document, input.ref.node)
  if (frame === null) return Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: refName(input.ref)}))
  return Effect.try({
    try: () => readFomTree(frame),
    catch: (cause) => designErrors.UNPARSED({file: input.file, detail: readDetail(cause)}),
  })
}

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
  `the fixture holds no node ${ref.node}, so there is no geometry in it to paint`

const sayNoBox = (ref: DesignRef): string =>
  `the fixture states no bounding box for node ${ref.node}, so its picture has no size`

const sayTooSmall = (scale: number): string =>
  `at scale ${String(scale)} the node paints to less than one pixel on a side`

const sayTooLarge = (scale: number): string =>
  `at scale ${String(scale)} the node paints to more than the ${String(MOST_PIXELS)} pixels this renderer paints`

const sayBadScale = (scale: number): string => `the scale ${String(scale)} is not a positive number of pixels per point`

const LATE = 'it did not paint the node inside the budget this call gave it'

const figmaFixtureSource: DesignSource = {
  read: (input) =>
    'pasted' in input
      ? Effect.flatMap(readNodesDocument(input.pasted, PASTED_REF), (document) =>
          Effect.map(grown({document, ref: PASTED_REF, file: PASTED}), (tree) =>
            keepServed(tree, {door: PASTED, read: 'fresh', age: JUST_READ}),
          ),
        )
      : Effect.flatMap(fixtureBody(input.ref), (body) =>
          Effect.flatMap(readNodesDocument(body, input.ref), (document) =>
            Effect.map(grown({document, ref: input.ref, file: FIXTURE_FILE}), (tree) => keepServed(tree, FIXTURE_READ)),
          ),
        ),
  shoot: (input) => {
    const unreached = (reason: string) =>
      unreachedShot({door: FIXTURE_DOOR, ref: input.ref, scale: input.scale, reason})
    if (!Number.isFinite(input.scale) || input.scale <= NOTHING) return unreached(sayBadScale(input.scale))
    return fixtureBody(input.ref).pipe(
      Effect.flatMap((body) => readNodesDocument(body, input.ref)),
      Effect.flatMap((document): Effect.Effect<Exported> => {
        const node = askedNode(document, input.ref)
        if (node === null) return unreached(sayNoNode(input.ref))
        const origin = node.absoluteBoundingBox
        if (origin === undefined || origin === null) return unreached(sayNoBox(input.ref))
        const size: Extent = {
          width: Math.round(origin.width * input.scale),
          height: Math.round(origin.height * input.scale),
        }
        if (size.width < SMALLEST_PICTURE || size.height < SMALLEST_PICTURE) return unreached(sayTooSmall(input.scale))
        if (size.width * size.height > MOST_PIXELS) return unreached(sayTooLarge(input.scale))
        const pixels = paintedPixels({node, origin, scale: input.scale, size})
        return Effect.succeed({
          shot: {bytes: writePng(pixels), width: pixels.width, height: pixels.height, scale: input.scale},
        })
      }),
      Effect.catch((cause) => unreached(cause.message)),
      Effect.timeoutOrElse({duration: input.deadline.ms, orElse: () => unreached(LATE)}),
    )
  },
}

export default figmaFixtureSource
