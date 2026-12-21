import {z} from 'zod'
import {RefSchema} from '../model/ref.js'

export const ReflowSchema = z.strictObject({
  kind: z.literal('reflow'),
  target: RefSchema,
  design: RefSchema,
  on: z.enum(['container', 'viewport']),
  at: z.number().int().positive(),
  becomes: z.enum(['row', 'column', 'wrap']),
  order: z.array(RefSchema).nullable(),
})

export type Reflow = z.infer<typeof ReflowSchema>
