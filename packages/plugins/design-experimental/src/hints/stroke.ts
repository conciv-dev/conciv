import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {AmountSchema, TokenSchema} from './amount.js'

const AUTHORED_ZERO = /^0(\.0+)?$/

const strokeSideFields = z.strictObject({
  side: z.enum(['top', 'end', 'bottom', 'start']),
  weight: AmountSchema,
})

type StrokeSideFields = z.infer<typeof strokeSideFields>

const draws = (side: StrokeSideFields) => typeof side.weight === 'string' || !AUTHORED_ZERO.test(side.weight.as)

export const StrokeSideSchema = strokeSideFields.refine(draws, 'a side that does not draw is absent, not zero')

export type StrokeSide = z.infer<typeof StrokeSideSchema>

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
