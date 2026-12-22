import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {RelationSchema, SpacedSchema} from './amount.js'

export const FlowSchema = z.strictObject({
  kind: z.literal('flow'),
  target: RefSchema,
  design: RefSchema,
  axis: z.enum(['row', 'column', 'layered']),
  wrap: z.enum(['none', 'at-child-min', 'auto-fit']),
  align: z.enum(['start', 'center', 'end', 'baseline', 'stretch']),
  justify: z.enum(['start', 'center', 'end', 'between', 'around']),
})

export type Flow = z.infer<typeof FlowSchema>

export const GapSchema = z.strictObject({
  kind: z.literal('gap'),
  target: RefSchema,
  design: RefSchema,
  amount: SpacedSchema,
  axis: z.enum(['both', 'row', 'column']),
})

export type Gap = z.infer<typeof GapSchema>

export const PadSchema = z.strictObject({
  kind: z.literal('pad'),
  target: RefSchema,
  design: RefSchema,
  top: SpacedSchema.nullable(),
  right: SpacedSchema.nullable(),
  bottom: SpacedSchema.nullable(),
  left: SpacedSchema.nullable(),
})

export type Pad = z.infer<typeof PadSchema>

export const FillSchema = z.strictObject({
  kind: z.literal('fill'),
  target: RefSchema,
  design: RefSchema,
  share: RelationSchema,
  basis: z.enum(['content', 'zero']),
})

export type Fill = z.infer<typeof FillSchema>

export const AlignSchema = z.strictObject({
  kind: z.literal('align'),
  target: RefSchema,
  design: RefSchema,
  push: z.enum(['auto', 'start', 'end']),
})

export type Align = z.infer<typeof AlignSchema>

export const BleedSchema = z.strictObject({
  kind: z.literal('bleed'),
  target: RefSchema,
  design: RefSchema,
  frame: RefSchema,
  edge: z.enum(['inline', 'block', 'both']),
  to: z.enum(['container', 'viewport']),
  why: z.string().trim().min(1),
})

export type Bleed = z.infer<typeof BleedSchema>
