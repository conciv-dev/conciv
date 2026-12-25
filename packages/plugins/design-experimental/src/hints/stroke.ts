import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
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
