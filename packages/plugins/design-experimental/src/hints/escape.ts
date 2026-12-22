import {z} from 'zod'
import {RefSchema} from '../model/ref.js'

const DepartureSchema = z.strictObject({
  renders: z.string().trim().min(1),
  suspect: z.enum(['design', 'undecided']),
})

export type Departure = z.infer<typeof DepartureSchema>

export const EscapeSchema = z.strictObject({
  kind: z.literal('escape'),
  target: RefSchema,
  design: RefSchema,
  property: z.string().trim().min(1),
  px: z.number(),
  departure: DepartureSchema.nullable(),
  why: z.string().trim().min(1),
})

export type Escape = z.infer<typeof EscapeSchema>
