import {z} from 'zod'
import {ChatContentPartSchema} from '@conciv/types/chat-types'

export const EXECUTE_TOOL_NAME = 'execute_typescript'

export const DISCOVER_TOOL_NAME = 'discover_tools'

export const WAIT_JOBS_TOOL_NAME = 'wait_jobs'

export const LIST_TABS_TOOL_NAME = 'list_tabs'

export const ExecuteInputSchema = z.object({
  typescriptCode: z
    .string()
    .describe(
      'TypeScript to run in the sandbox. Call capabilities as async sandbox functions, discover them with the `discover_tools` tool, and return a value to pass results back.',
    ),
})

export const ExecuteErrorSchema = z.object({
  message: z.string(),
  name: z.string().optional(),
  line: z.number().optional(),
})

export const ExecuteResultSchema = z.object({
  success: z.boolean(),
  result: z.unknown().optional(),
  logs: z.array(z.string()).optional(),
  error: ExecuteErrorSchema.optional(),
  files: z.array(ChatContentPartSchema).optional(),
})

export type ExecuteResult = z.infer<typeof ExecuteResultSchema>
export type ExecuteError = z.infer<typeof ExecuteErrorSchema>
