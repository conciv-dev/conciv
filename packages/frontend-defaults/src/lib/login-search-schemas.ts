import {z} from 'zod'

export const loginSearchSchema = z.object({
  redirect: z
    .string()
    .regex(/^\/(?![/\\])/)
    .optional()
    .catch(undefined),
  notice: z.literal('linkRefused').optional().catch(undefined),
})
