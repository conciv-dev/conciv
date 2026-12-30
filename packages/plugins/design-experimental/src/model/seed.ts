import {z} from 'zod'
import {RefSchema} from './ref.js'
import {EdgeReasonSchema} from './edge.js'

export const SeedSchema = z.strictObject({
  left: RefSchema,
  right: RefSchema,
  weight: z.number().finite().nonnegative(),
  why: EdgeReasonSchema,
})

export type Seed = z.infer<typeof SeedSchema>
