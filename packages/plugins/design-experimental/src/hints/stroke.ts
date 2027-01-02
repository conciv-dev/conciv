import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {readLengthPx} from '../model/length.js'
import {readInsetEdge} from './declared-and-measured.js'
import type {CssomNode, FomNode} from '../model/nodes.js'
import {INSET_SIDES, type InsetSide} from '../model/geometry.js'
import {AmountSchema, authoredAs, TokenSchema} from './amount.js'

const AUTHORED_ZERO = /^0(\.0+)?$/

const strokeSideFields = z.strictObject({
  side: z.enum(['top', 'end', 'bottom', 'start']),
  weight: AmountSchema,
})

type StrokeSideFields = z.infer<typeof strokeSideFields>

const draws = (side: StrokeSideFields) =>
  typeof side.weight === 'string' || !AUTHORED_ZERO.test(authoredAs(side.weight))

const StrokeSideSchema = strokeSideFields.refine(draws, 'a side that does not draw is absent, not zero')

export type StrokeSide = StrokeSideFields['side']

export const StrokeSchema = z.strictObject({
  kind: z.literal('stroke'),
  target: RefSchema,
  design: RefSchema,
  align: z.enum(['inside', 'center', 'outside']),
  weight: AmountSchema,
  color: TokenSchema,
  sides: z.array(StrokeSideSchema),
})

export type Stroke = z.infer<typeof StrokeSchema>

export const BORDER_COLOR = 'border-color'

export const borderWidthProperty = (side: InsetSide): string => `border-${side}-width`

export const borderColourProperty = (side: InsetSide): string => `border-${side}-color`

export const readBorderColour = (properties: Readonly<Record<string, string>>, side: InsetSide): string | null =>
  properties[borderColourProperty(side)] ?? properties[BORDER_COLOR] ?? null

export const STROKE_WIDTH = 'stroke-width'

export const STROKE_PAINT = 'stroke'

const DRAWS_NOTHING = 'none'

const DRAWS_ITS_EDGE_AS_A_VECTOR: readonly string[] = [
  'svg',
  'path',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'rect',
]

export const drawsItsEdgeAsAVector = (tag: string): boolean => DRAWS_ITS_EDGE_AS_A_VECTOR.includes(tag.toLowerCase())

const NOTHING_DRAWN = 0

export type VectorStroke = {readonly width: number; readonly colour: string | null}

export const readVectorStroke = (properties: Readonly<Record<string, string>>): VectorStroke | null => {
  const painted = properties[STROKE_PAINT]
  const drawn = properties[STROKE_WIDTH]
  if (painted === undefined || drawn === undefined) return null
  if (painted.trim() === DRAWS_NOTHING) return {width: NOTHING_DRAWN, colour: null}
  const px = readLengthPx(drawn)
  return px === null ? null : {width: px, colour: painted}
}

const BOX_SHADOW = 'box-shadow'

const OUTLINE_WIDTH = 'outline-width'

const OUTLINE_STYLE = 'outline-style'

const OUTLINE_COLOUR = 'outline-color'

const OUTLINE_OFFSET = 'outline-offset'

const NO_WIDTH = '0px'

const readPropertyLength = (properties: Readonly<Record<string, string>>, property: string): number | null => {
  const value = properties[property]
  return value === undefined ? null : readLengthPx(value)
}

type InsideEdge = {
  readonly width: number
  readonly colour: string
  readonly shadow: string | null
  readonly sides: readonly InsetSide[]
}

const edgeOfTheShadow = (properties: Readonly<Record<string, string>>): InsideEdge | null => {
  const shadow = properties[BOX_SHADOW]
  if (shadow === undefined || shadow.trim() === DRAWS_NOTHING) return null
  const edge = readInsetEdge(shadow)
  return edge === null ? null : {width: edge.width, colour: edge.colour, shadow: edge.remaining, sides: edge.sides}
}

const outlineDrawnInward = (properties: Readonly<Record<string, string>>): InsideEdge | null => {
  const drawn = properties[OUTLINE_STYLE]
  const colour = properties[OUTLINE_COLOUR]
  if (drawn === undefined || colour === undefined || drawn.trim() === DRAWS_NOTHING) return null
  const width = readPropertyLength(properties, OUTLINE_WIDTH)
  const offset = readPropertyLength(properties, OUTLINE_OFFSET)
  if (width === null || offset === null || width <= NOTHING_DRAWN) return null
  return width + offset === NOTHING_DRAWN ? {width, colour, shadow: null, sides: INSET_SIDES} : null
}

const drawsEverySide = (sides: readonly InsetSide[]): boolean => INSET_SIDES.every((side) => sides.includes(side))

export const readEdgeStyle = <Style extends CssomNode | null | undefined>(
  style: Style,
  input: {readonly node: FomNode | null; readonly tag: string},
): CssomNode | Style => {
  if (!style || input.node?.stroke?.align !== 'inside' || drawsItsEdgeAsAVector(input.tag)) return style
  if (!INSET_SIDES.every((side) => style.properties[borderWidthProperty(side)] === NO_WIDTH)) return style
  const edge = edgeOfTheShadow(style.properties) ?? outlineDrawnInward(style.properties)
  if (edge === null) return style
  const width = `${edge.width}px`
  const properties: Record<string, string> = {...style.properties}
  if (drawsEverySide(edge.sides)) properties['border-width'] = width
  if (edge.shadow !== null) properties[BOX_SHADOW] = edge.shadow
  for (const side of edge.sides) {
    properties[borderWidthProperty(side)] = width
    properties[borderColourProperty(side)] = edge.colour
  }
  return {...style, properties}
}
