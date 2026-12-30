import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import {HINT_KINDS} from '../hints/hint.js'
import {RefusedSchema} from '../hints/refused.js'

export const UnexpressibleSchema = z.strictObject({
  kind: z.enum(HINT_KINDS),
  target: RefSchema.nullable(),
  design: RefSchema.nullable(),
  refused: RefusedSchema.nullable(),
  statedPx: z.number().nullable(),
  reason: z.string().min(1),
})

export type Unexpressible = z.infer<typeof UnexpressibleSchema>
