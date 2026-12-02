import {z} from 'zod'
import {CODE_MODE_TIMEOUT_MS} from '@conciv/types/chat-types'
import {WaitJobsCallSchema} from '@conciv/protocol/execute-schemas'

export const PAGE_QUEUE_SYNC_MS = CODE_MODE_TIMEOUT_MS - 30_000
export const PAGE_QUEUE_MAX_ACTIONS = 50
export const PAGE_QUEUE_STOPPED = 'QUEUE_STOPPED'
export const PAGE_QUEUE_REFUSED = 'QUEUE_REFUSED'
export const PAGE_QUEUE_STOPPED_MESSAGE = 'stopped by the user before this action'

export const PAGE_REPORTED_ERROR_CODES = ['unknown-verb', 'invalid-args', 'handler-error'] as const
export const PAGE_TRANSPORT_ERROR_CODES = ['no-widget', 'timeout'] as const
export const PAGE_ERROR_CODES = [...PAGE_REPORTED_ERROR_CODES, ...PAGE_TRANSPORT_ERROR_CODES] as const
export type PageErrorCode = (typeof PAGE_ERROR_CODES)[number]
export const PageRaisedErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string(),
  data: z.unknown().optional(),
})
export type PageRaisedError = z.infer<typeof PageRaisedErrorSchema>

export const PageErrorSchema = z.object({
  code: z.enum(PAGE_REPORTED_ERROR_CODES),
  message: z.string(),
  raised: PageRaisedErrorSchema.optional(),
})
export type PageError = z.infer<typeof PageErrorSchema>

export type PageResult = Record<string, unknown>

export function ok(data: Record<string, unknown> = {}): PageResult {
  return {ok: true, ...data}
}

export const SymbolicateFrameSchema = z.object({
  fileName: z.string().min(1),
  line: z.number().int().min(1),
  column: z.number().int().min(0).optional(),
})
export const SymbolicateSchema = z.object({frames: z.array(SymbolicateFrameSchema).min(1).max(32)})

export const PageQueueOutcomeSchema = z.discriminatedUnion('ok', [
  z.object({index: z.number().int(), tool: z.string(), ok: z.literal(true), result: z.record(z.string(), z.unknown())}),
  z.object({index: z.number().int(), tool: z.string(), ok: z.literal(false), error: z.string()}),
])
export type PageQueueOutcome = z.infer<typeof PageQueueOutcomeSchema>

export const PageQueueResultSchema = z.object({
  queueId: z.string(),
  status: z.enum(['finished', 'stopped', 'lost']),
  outcomes: z.array(PageQueueOutcomeSchema),
  failed: z.number().int(),
  played: z.number().int(),
})
export type PageQueueResult = z.infer<typeof PageQueueResultSchema>

const HubWait = {
  job: z.string().optional().describe('the job id, for an outside agent: wait_jobs reads its result'),
  wait: WaitJobsCallSchema.optional(),
}

export const PageQueueHandleSchema = z.object({queueId: z.string(), actions: z.number().int(), ...HubWait})
export type PageQueueHandle = z.infer<typeof PageQueueHandleSchema>

export const PageQueueProgressSchema = z.object({
  queueId: z.string(),
  status: z.literal('playing'),
  done: z.number().int(),
  of: z.number().int(),
  ...HubWait,
})
export type PageQueueProgress = z.infer<typeof PageQueueProgressSchema>
