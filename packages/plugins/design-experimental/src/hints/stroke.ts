import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import type {InsetSide} from '../model/geometry.js'
import {readLengthPx} from '../model/length.js'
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

export const borderColourProperty = (side: InsetSide): string => `border-${side}-color`

export const readBorderColour = (properties: Readonly<Record<string, string>>, side: InsetSide): string | null =>
  properties[borderColourProperty(side)] ?? properties[BORDER_COLOR] ?? null

export const STROKE_WIDTH = 'stroke-width'

export const STROKE_PAINT = 'stroke'

const PAINTS_NO_STROKE = 'none'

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
  if (painted.trim() === PAINTS_NO_STROKE) return {width: NOTHING_DRAWN, colour: null}
  const px = readLengthPx(drawn)
  return px === null ? null : {width: px, colour: painted}
}
