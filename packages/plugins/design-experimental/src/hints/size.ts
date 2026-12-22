import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {TokenSchema} from './amount.js'

const AXES = ['width', 'height'] as const

export type SizeAxis = (typeof AXES)[number]

const FixedSchema = z.strictObject({axis: z.enum(AXES), size: TokenSchema})

export type Fixed = z.infer<typeof FixedSchema>

const statesEachAxisOnce = (fixed: readonly Fixed[]): boolean =>
  new Set(fixed.map((one) => one.axis)).size === fixed.length

const FixedAxesSchema = z
  .array(FixedSchema)
  .nonempty()
  .refine(statesEachAxisOnce, 'an axis states one fixed size, and a second statement about it is another reading')

export const SizeSchema = z.strictObject({
  kind: z.literal('size'),
  target: RefSchema,
  design: RefSchema,
  fixed: FixedAxesSchema,
})

export type FixedSize = z.infer<typeof SizeSchema>
