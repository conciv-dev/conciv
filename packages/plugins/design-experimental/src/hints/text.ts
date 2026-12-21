import {z} from 'zod'
import {RefSchema} from '../model/ref.js'

export const TextSchema = z.strictObject({
  kind: z.literal('text'),
  target: RefSchema,
  design: RefSchema,
  says: z.string().trim().min(1),
  renders: z.string().nullable(),
  difference: z.enum(['different-words', 'truncated', 'placeholder', 'unread']),
})

export type Text = z.infer<typeof TextSchema>

export type Difference = Text['difference']
