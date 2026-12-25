import {z} from 'zod'
import {RefSchema} from '../model/ref.js'

export const ARRANGEMENTS = ['row', 'column', 'wrap', 'scroll'] as const

const ArrangementSchema = z.enum(ARRANGEMENTS)

export type Arrangement = z.infer<typeof ArrangementSchema>

export const ReflowSchema = z.strictObject({
  kind: z.literal('reflow'),
  target: RefSchema,
  design: RefSchema,
  on: z.enum(['container', 'viewport']),
  holds: z.enum(['keeps-it', 'under-it', 'states-no-smallest-child']),
  becomes: ArrangementSchema,
  arranges: ArrangementSchema,
  order: z.array(RefSchema).nullable(),
  why: z.string().trim().min(1),
})

export type Reflow = z.infer<typeof ReflowSchema>
