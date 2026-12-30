import {z} from 'zod'
import {isOutsideCallMessageId} from '@conciv/types/chat-message-types'
import {ChatEventType, codeModeErrorEvent} from '@conciv/types/chat-event-types'
import {defineChatMiddleware, type ModelMessage, withTanstackMetadata} from '@tanstack/ai'

const StoppedSchema = z.object({conciv: z.object({stopped: z.literal(true)})})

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

const ExecuteCallSchema = z.looseObject({toolCallId: z.string().min(1)})

export function executeOutcomes() {
  const denied = new Set<string>()
  return defineChatMiddleware({
    name: 'conciv-execute-outcomes',
    onChunk: (_ctx, chunk) => {
      const failed = codeModeErrorEvent.parse(chunk)
      if (failed !== null) {
        const parent = ExecuteCallSchema.safeParse(failed)
        if (parent.success && failed.outcome === 'denied') denied.add(parent.data.toolCallId)
        return []
      }
      if (chunk.type !== ChatEventType.TOOL_CALL_RESULT) return
      if (denied.has(chunk.toolCallId) && failedRun(chunk.content))
        return [withTanstackMetadata(chunk, {toolResultOutcome: 'denied'})]
      if (StoppedSchema.safeParse(chunk.metadata).success)
        return [withTanstackMetadata(chunk, {toolResultOutcome: 'cancelled'})]
    },
  })
}
