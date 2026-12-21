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

export const PaintedBySchema = z.strictObject({
  kind: z.literal('painted-by'),
  node: RefSchema,
  parent: RefSchema,
  layer: z.number().int(),
})

export type PaintedBy = z.infer<typeof PaintedBySchema>

export const SetupSchema = z.strictObject({
  kind: z.literal('setup'),
  need: z.enum(['vocabulary', 'page', 'key']),
  run: z.string().trim().min(1),
  why: z.string().trim().min(1),
})

export type Setup = z.infer<typeof SetupSchema>
