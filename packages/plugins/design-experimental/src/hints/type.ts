import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {ChSchema, PercentSchema, TokenSchema} from './amount.js'
import {DrawnSchema, RendersSchema, StatedTypefaceSchema} from './typeface.js'

const TYPE_SAYS_SOMETHING =
  'a type hint states a step, a leading, a tracking, a typeface, a slant, a weight, or any of them'

const AngleSchema = z.string().regex(/^-?\d+(\.\d+)?deg$/, 'an angle in degrees, such as 135deg')

const LinesAtWidthSchema = z.strictObject({
  lines: z.string().regex(/^[1-9]\d*$/, 'a line count, such as 2'),
  at: ChSchema,
})

const TypefaceSchema = z.strictObject({
  states: StatedTypefaceSchema,
  asks: RendersSchema,
  draws: DrawnSchema,
})

export type Typeface = z.infer<typeof TypefaceSchema>

const WeightSchema = z.string().regex(/^\d{1,4}$/, 'a font weight, such as 600')

export const TypeSchema = z
  .strictObject({
    kind: z.literal('type'),
    target: RefSchema,
    design: RefSchema,
    token: TokenSchema.nullable(),
    leading: TokenSchema.nullable(),
    tracking: TokenSchema.nullable(),
    typeface: TypefaceSchema.nullable(),
    slant: z.enum(['italic', 'upright']).nullable(),
    weight: WeightSchema.nullable(),
    measure: ChSchema.nullable(),
    lines: LinesAtWidthSchema.nullable(),
    trim: z.enum(['none', 'cap-alphabetic']).nullable(),
  })
  .refine(
    (type) =>
      type.token !== null ||
      type.leading !== null ||
      type.tracking !== null ||
      type.typeface !== null ||
      type.slant !== null ||
      type.weight !== null,
    TYPE_SAYS_SOMETHING,
  )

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
