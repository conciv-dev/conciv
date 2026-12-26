import {z} from 'zod'
import {HINT_KINDS} from '../hints/hint.js'
import {RefSchema} from '../model/ref.js'

export const UnexpressibleSchema = z.strictObject({
  kind: z.enum(HINT_KINDS),
  target: RefSchema.nullable(),
  design: RefSchema.nullable(),
  reason: z.string().min(1),
})

export type Unexpressible = z.infer<typeof UnexpressibleSchema>
