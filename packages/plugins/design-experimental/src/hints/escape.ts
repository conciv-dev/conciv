import {z} from 'zod'
import {RefSchema} from '../model/ref.js'

export const EscapeSchema = z.strictObject({
  kind: z.literal('escape'),
  target: RefSchema,
  design: RefSchema,
  property: z.string().trim().min(1),
  px: z.number(),
  why: z.string().trim().min(1),
})

export type Escape = z.infer<typeof EscapeSchema>
