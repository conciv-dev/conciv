import {z} from 'zod'
import {EdgeKindSchema} from './edge.js'
import {RefSchema} from './ref.js'

export const DecisionSchema = z.object({
  node: RefSchema,
  element: RefSchema.nullable(),
  kind: EdgeKindSchema,
  who: z.enum(['person', 'agent']),
})

export type Decision = z.infer<typeof DecisionSchema>
