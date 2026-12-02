import {z} from 'zod'
import type {ToolCallPart, ToolResultPart} from '@conciv/types/chat-message-types'
import {parseResultPayload} from './tool-util.js'

export type ToolStatus = 'running' | 'complete' | 'error' | 'approval' | NonNullable<ToolResultPart['outcome']>

const UnfinishedActSchema = z.object({ok: z.literal(false), error: z.object({message: z.string()})})

const REFUSED = /^(The person said no to |The app refused )/

const CANCELLED = / was cancelled\.$/

function unfinishedOutcome(result: ToolResultPart | undefined): ToolStatus | undefined {
  const act = UnfinishedActSchema.safeParse(parseResultPayload(result))
  if (!act.success) return undefined
  if (REFUSED.test(act.data.error.message)) return 'denied'
  if (CANCELLED.test(act.data.error.message)) return 'cancelled'
  return undefined
}

export function toolStatus(part: ToolCallPart, result: ToolResultPart | undefined): ToolStatus {
  if (part.state === 'approval-requested') return 'approval'
  if (result?.outcome !== undefined) return result.outcome
  if (result?.state === 'error') return 'error'
  const unfinished = unfinishedOutcome(result)
  if (unfinished !== undefined) return unfinished
  if (result?.state === 'complete' || part.state === 'complete' || part.output !== undefined) return 'complete'
  return 'running'
}
