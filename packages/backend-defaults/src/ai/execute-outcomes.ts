import {z} from 'zod'
import {defineChatMiddleware, RUN_CANCEL_REASON, withTanstackMetadata, type ModelMessage} from '@tanstack/ai'
import {ChatEventType, codeModeErrorEvent, type ChatEvent} from '@conciv/types/chat-event-types'
import {isOutsideCallMessageId} from '@conciv/types/chat-message-types'

const EXECUTE_TOOL_SUFFIX = 'execute_typescript'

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

type Execution = {executes: string[]; denied: string[]}

function resultOutcome(execution: Execution, chunk: ChatEvent, stopped: boolean): ChatEvent[] | undefined {
  if (chunk.type !== ChatEventType.TOOL_CALL_RESULT) return undefined
  const denied = execution.denied.includes(chunk.toolCallId) && failedRun(chunk.content)
  const cancelled = stopped && execution.executes.includes(chunk.toolCallId)
  if (!denied && !cancelled) return undefined
  return [withTanstackMetadata(chunk, {toolResultOutcome: denied ? 'denied' : 'cancelled'})]
}

export function executeOutcomes() {
  const execution: Execution = {executes: [], denied: []}
  return defineChatMiddleware({
    name: 'conciv-execute-outcomes',
    onChunk: (ctx, chunk) => {
      if (chunk.type === ChatEventType.TOOL_CALL_START && chunk.toolCallName.endsWith(EXECUTE_TOOL_SUFFIX)) {
        execution.executes.push(chunk.toolCallId)
      }
      const failed = codeModeErrorEvent.parse(chunk)
      if (failed !== null) {
        const parent = ExecuteCallSchema.safeParse(failed)
        if (parent.success && failed.outcome === 'denied') execution.denied.push(parent.data.toolCallId)
        return []
      }
      return resultOutcome(execution, chunk, ctx.signal?.reason === RUN_CANCEL_REASON)
    },
  })
}
