import {z} from 'zod'
import {
  defineChatMiddleware,
  RUN_CANCEL_REASON,
  withTanstackMetadata,
  normalizeToolResult,
  type AfterToolCallInfo,
  type ModelMessage,
} from '@tanstack/ai'
import {ChatEventType, codeModeErrorEvent, type ChatEvent} from '@conciv/types/chat-event-types'
import {isOutsideCallMessageId} from '@conciv/types/chat-message-types'
import {isStopped} from './code-mode.js'

function hasContent(message: ModelMessage): boolean {
  return message.content !== null && message.content.length > 0
}

function unansweredOutsideCallIds(messages: ModelMessage[]): string[] {
  const answered = messages.flatMap((message) => (message.role === 'tool' ? [message.toolCallId] : []))
  return messages
    .filter((message) => message.role === 'assistant' && isOutsideCallMessageId(message.id))
    .flatMap((message) => (message.toolCalls ?? []).map((call) => call.id))
    .filter((id) => !answered.includes(id))
}

export function withoutUnansweredOutsideCalls(messages: ModelMessage[]): ModelMessage[] {
  const hidden = unansweredOutsideCallIds(messages)
  if (hidden.length === 0) return messages
  return messages.flatMap((message) => {
    if (message.role === 'tool')
      return message.toolCallId !== undefined && hidden.includes(message.toolCallId) ? [] : [message]
    const toolCalls = (message.toolCalls ?? []).filter((call) => !hidden.includes(call.id))
    if (toolCalls.length === (message.toolCalls ?? []).length) return [message]
    const {toolCalls: _dropped, ...rest} = message
    if (toolCalls.length > 0) return [{...rest, toolCalls}]
    return hasContent(message) ? [rest] : []
  })
}

const FailedRunSchema = z.looseObject({success: z.literal(false)})

function failedRun(content: unknown): boolean {
  if (typeof content !== 'string') return false
  try {
    return FailedRunSchema.safeParse(JSON.parse(content)).success
  } catch {
    return false
  }
}

const DeniedCallSchema = z.object({toolCallId: z.string().min(1), outcome: z.literal('denied')})

const StoppedSchema = z.object({conciv: z.object({stopped: z.literal(true)})})

type ToolResult = Extract<ChatEvent, {type: 'TOOL_CALL_RESULT'}>

export type PendingCalls = Map<string, {start: number; result?: ToolResult}>

function bufferedResult(info: AfterToolCallInfo, call: {start: number; denied: boolean}): ToolResult {
  const error = info.error instanceof Error ? info.error.message : 'Unknown error'
  const value = info.ok ? info.result : {error}
  const content = normalizeToolResult(value)
  const end = Date.now()
  const result: ToolResult = {
    type: ChatEventType.TOOL_CALL_RESULT,
    toolCallId: info.toolCallId,
    messageId: info.toolCallId,
    timestamp: end,
    content: typeof content === 'string' ? content : JSON.stringify(content),
    metadata: {...info.metadata, time: {start: call.start, end}},
  }
  return withTanstackMetadata(result, {
    ...(!info.ok && {state: 'output-error'}),
    ...(typeof value === 'string' && {toolResultKind: 'text'}),
    ...(call.denied && failedRun(result.content) && {toolResultOutcome: 'denied'}),
  })
}

function interrupted(info: AfterToolCallInfo, signal: AbortSignal | undefined): boolean {
  if (!signal?.aborted) return false
  if (info.ok) return StoppedSchema.safeParse(info.metadata).success
  return (
    isStopped(info.error) ||
    info.error === signal.reason ||
    (info.error instanceof Error &&
      (info.error.name === 'AbortError' || (info.duration === 0 && info.error.message === 'Operation aborted')))
  )
}

export function executeOutcomes(pending: PendingCalls) {
  const denied = new Set<string>()
  return defineChatMiddleware({
    name: 'conciv-execute-outcomes',
    onAfterToolCall: (ctx, info) => {
      const call = pending.get(info.toolCallId)
      if (call !== undefined && !interrupted(info, ctx.signal)) {
        call.result = bufferedResult(info, {start: call.start, denied: denied.has(info.toolCallId)})
      }
    },
    onChunk: (ctx, chunk) => {
      const failed = codeModeErrorEvent.parse(chunk)
      if (failed !== null) {
        const parent = DeniedCallSchema.safeParse(failed)
        if (parent.success) denied.add(parent.data.toolCallId)
        return []
      }
      if (chunk.type !== ChatEventType.TOOL_CALL_RESULT) return
      if (denied.has(chunk.toolCallId) && failedRun(chunk.content)) {
        return [withTanstackMetadata(chunk, {toolResultOutcome: 'denied'})]
      }
      if (ctx.signal?.reason === RUN_CANCEL_REASON && StoppedSchema.safeParse(chunk.metadata).success) {
        return [withTanstackMetadata(chunk, {toolResultOutcome: 'cancelled'})]
      }
    },
  })
}
