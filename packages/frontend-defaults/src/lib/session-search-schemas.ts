import {z} from 'zod'
import {SessionId} from '@conciv/types/chat-types'

export const sessionPickerSearchSchema = z.object({
  open: z.literal(true).optional().catch(undefined),
  sessionSearch: z.coerce.string().default('').catch(''),
  allProjects: z.boolean().default(false).catch(false),
  core: z.string().optional().catch(undefined),
  settings: z.record(z.string(), z.unknown()).optional().catch(undefined),
})

export const panelSessionSearchSchema = z.object({
  popOut: z.literal('lost').optional().catch(undefined),
  new: SessionId.optional().catch(undefined),
})
