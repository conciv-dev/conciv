import {z} from 'zod'
import {CardinalitySchema, EdgeKindSchema, EdgeReasonSchema, MovedSchema} from './edge.js'
import {ModelSchema} from './ref.js'

export const StandingStateSchema = z.enum(['matched', 'tentative', 'lost', 'orphan'])

export type StandingState = z.infer<typeof StandingStateSchema>

export const EdgeRowSchema = z.object({
  nodeModel: ModelSchema,
  nodeKey: z.string().min(1),
  state: StandingStateSchema.nullable(),
  runs: z.number().int().nonnegative(),
  missing: z.number().int().nonnegative(),
  listed: z.boolean(),
  kind: EdgeKindSchema.nullable(),
  rightModel: ModelSchema.nullable(),
  rightKey: z.string().min(1).nullable(),
  cardinality: CardinalitySchema.nullable(),
  confidence: z.number().nullable(),
  margin: z.number().nullable(),
  pinned: z.boolean().nullable(),
  reason: EdgeReasonSchema.nullable(),
  moved: MovedSchema.nullable(),
})

export type EdgeRow = z.infer<typeof EdgeRowSchema>

export const BallotRowSchema = z.object({
  nodeModel: ModelSchema,
  nodeKey: z.string().min(1),
  candidateModel: ModelSchema,
  candidateKey: z.string().min(1),
  total: z.number(),
  terms: z.record(z.string().min(1), z.number()),
  won: z.boolean(),
})

export type BallotRow = z.infer<typeof BallotRowSchema>
