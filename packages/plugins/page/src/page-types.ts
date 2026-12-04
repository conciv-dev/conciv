import {z} from 'zod'
import {CODE_MODE_TIMEOUT_MS} from '@conciv/types/chat-types'
import {PageRaisedErrorSchema} from '@conciv/protocol/page'

export const PAGE_QUEUE_SYNC_MS = CODE_MODE_TIMEOUT_MS - 30_000
export const PAGE_QUEUE_STOPPED = 'QUEUE_STOPPED'
export const PAGE_QUEUE_REFUSED = 'QUEUE_REFUSED'
export const PAGE_QUEUE_STOPPED_MESSAGE = 'stopped by the user before this action'

const PAGE_REPORTED_ERROR_CODES = ['unknown-verb', 'invalid-args', 'handler-error'] as const
const PAGE_TRANSPORT_ERROR_CODES = ['no-widget', 'timeout'] as const
const PAGE_ERROR_CODES = [...PAGE_REPORTED_ERROR_CODES, ...PAGE_TRANSPORT_ERROR_CODES] as const
export type PageErrorCode = (typeof PAGE_ERROR_CODES)[number]

const PageErrorSchema = z.object({
  code: z.enum(PAGE_REPORTED_ERROR_CODES),
  message: z.string(),
  raised: PageRaisedErrorSchema.optional(),
})
export type PageError = z.infer<typeof PageErrorSchema>

export type PageResult = Record<string, unknown>

export function ok(data: Record<string, unknown> = {}): PageResult {
  return {ok: true, ...data}
}
