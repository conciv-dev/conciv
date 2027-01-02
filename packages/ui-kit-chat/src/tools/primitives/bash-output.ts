import {z} from 'zod'
import {parseResultPayload, resultText} from './tool-util.js'
import type {ToolResultPart} from '@conciv/types/chat-message-types'

const BashOutputSchema = z
  .object({stdout: z.string().optional(), stderr: z.string().optional(), exitCode: z.number().optional()})
  .refine((output) => output.stdout !== undefined || output.stderr !== undefined || output.exitCode !== undefined)

export type BashOutput = z.infer<typeof BashOutputSchema>

export function parseBashOutput(result: ToolResultPart | undefined): BashOutput {
  if (!result) return {}
  const parsed = BashOutputSchema.safeParse(parseResultPayload(result))
  return parsed.success ? parsed.data : {stdout: resultText(result)}
}
