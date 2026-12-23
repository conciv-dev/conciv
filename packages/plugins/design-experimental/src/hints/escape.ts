import {z} from 'zod'
import {RefSchema} from '../model/ref.js'

const EscapeDepartureSchema = z.strictObject({
  renders: z.string().trim().min(1),
  suspect: z.enum(['design', 'undecided']),
})

export type EscapeDeparture = z.infer<typeof EscapeDepartureSchema>

export const EscapeSchema = z.strictObject({
  kind: z.literal('escape'),
  target: RefSchema,
  design: RefSchema,
  property: z.string().trim().min(1),
  px: z.number(),
  departure: EscapeDepartureSchema.nullable(),
  variable: z.string().trim().min(1).nullable(),
  why: z.string().trim().min(1),
})

export type Escape = z.infer<typeof EscapeSchema>
