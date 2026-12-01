import {z} from 'zod'
import {RebaseRecordSchema, TurnRecordSchema} from '../turn-log.js'

const ScoredRebaseSchema = RebaseRecordSchema.extend({siteKey: z.string().min(1)})

export const ScoredLineSchema = z.discriminatedUnion('kind', [TurnRecordSchema, ScoredRebaseSchema])

export type ScoredRebase = z.infer<typeof ScoredRebaseSchema>
export type ScoredLine = z.infer<typeof ScoredLineSchema>
