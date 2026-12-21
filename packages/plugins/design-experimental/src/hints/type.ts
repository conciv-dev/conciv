import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {ChSchema, PercentSchema, TokenSchema} from './amount.js'

const AngleSchema = z.string().regex(/^-?\d+(\.\d+)?deg$/, 'an angle in degrees, such as 135deg')

const LinesAtWidthSchema = z.strictObject({
  lines: z.string().regex(/^[1-9]\d*$/, 'a line count, such as 2'),
  at: ChSchema,
})

export const TypeSchema = z.strictObject({
  kind: z.literal('type'),
  target: RefSchema,
  design: RefSchema,
  token: TokenSchema,
  measure: ChSchema.nullable(),
  lines: LinesAtWidthSchema.nullable(),
  trim: z.enum(['none', 'cap-alphabetic']).nullable(),
})

export type Type = z.infer<typeof TypeSchema>

const GradientStopSchema = z.strictObject({color: TokenSchema, at: PercentSchema})

export const PaintLayerSchema = z.discriminatedUnion('layer', [
  z.strictObject({layer: z.literal('solid'), color: TokenSchema}),
  z.strictObject({layer: z.literal('gradient'), angle: AngleSchema, stops: z.array(GradientStopSchema)}),
  z.strictObject({
    layer: z.literal('image'),
    source: RefSchema,
    fit: z.enum(['cover', 'contain', 'none']),
    repeat: z.boolean(),
  }),
  z.strictObject({layer: z.literal('shadow'), token: TokenSchema, color: TokenSchema, inset: z.boolean()}),
])

export const PaintSchema = z.strictObject({
  kind: z.literal('paint'),
  target: RefSchema,
  design: RefSchema,
  stack: z.array(PaintLayerSchema),
})

export type Paint = z.infer<typeof PaintSchema>
