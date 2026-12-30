import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {INSET_SIDES} from '../model/geometry.js'
import {RelationSchema, type Spaced, SpacedSchema} from './amount.js'

const PAD_SIDE_WORDS = ['agreed', 'unstated', 'unread', 'unnamed'] as const

const PadSideWordSchema = z.enum(PAD_SIDE_WORDS)

export type PadSideWord = z.infer<typeof PadSideWordSchema>

export const PadSideSchema = z.union([SpacedSchema, PadSideWordSchema])

export type PadSide = z.infer<typeof PadSideSchema>

export const statesAnAmount = (side: PadSide): side is Spaced => !PAD_SIDE_WORDS.some((word) => word === side)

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
  top: PadSideSchema,
  right: PadSideSchema,
  bottom: PadSideSchema,
  left: PadSideSchema,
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

export const BLEED_SIDE = 'design'

export const BleedSchema = z.strictObject({
  kind: z.literal('bleed'),
  target: RefSchema,
  design: RefSchema,
  frame: RefSchema,
  sides: z.array(z.enum(INSET_SIDES)).min(1).readonly(),
  to: z.enum(['container', 'viewport']),
})

export type Bleed = z.infer<typeof BleedSchema>
