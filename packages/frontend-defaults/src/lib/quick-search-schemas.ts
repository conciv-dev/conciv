import {z} from 'zod'
import {SessionId} from '@conciv/types/chat-types'

export const quickSearchSchema = z.object({
  panes: z.array(SessionId).default([]).catch([]),
  focus: z.number().int().min(0).default(0).catch(0),
  from: z
    .string()
    .regex(/^\/(?![/\\])/)
    .optional()
    .catch(undefined),
})
