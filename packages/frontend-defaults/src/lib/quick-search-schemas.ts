import {z} from 'zod'

export const quickSearchSchema = z.object({
  panes: z.string().default('').catch(''),
  focus: z.number().int().min(0).default(0).catch(0),
  from: z
    .string()
    .regex(/^\/(?![/\\])/)
    .optional()
    .catch(undefined),
})
