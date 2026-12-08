import {interleaveActivityRecords, modelMessagesToUIMessages, type ActivityRecord} from '@tanstack/ai'
import {z} from 'zod'
import {codeModeActivity} from '@conciv/types/chat-event-types'
import {permissionActivity} from '@conciv/types/permission-rows'
import type {ChatMessage, ModelMessage} from '@conciv/types/chat-message-types'

const RunMetadataSchema = z.object({tanstack: z.object({run: z.object({id: z.string()})})})

export function readRun(message: ChatMessage): string | null {
  const parsed = RunMetadataSchema.safeParse(message.metadata)
  return parsed.success ? parsed.data.tanstack.run.id : null
}

export function sameTurn(previous: ChatMessage, message: ChatMessage): boolean {
  if (previous.id === message.id) return true
  if (previous.role !== 'assistant' || message.role !== 'assistant') return false
  const run = readRun(message)
  return run !== null && run === readRun(previous)
}

const CALL_ROW_TYPES: readonly string[] = [codeModeActivity.activityType, permissionActivity.activityType]

function isCallRow(message: ChatMessage): boolean {
  return (
    message.role === 'activity' &&
    message.parts.some((part) => part.type === 'activity' && CALL_ROW_TYPES.includes(part.activityType))
  )
}

function replyStart(messages: readonly ChatMessage[], at: number): number {
  const previous = messages[at - 1]
  if (previous?.role !== 'assistant') return at
  const next = messages[at]
  if (next !== undefined && !sameTurn(previous, next)) return at
  return replyStart(messages, at - 1)
}

export function callRowsAtReplyStart(
  thread: readonly ModelMessage[],
  records: readonly ActivityRecord[],
): ActivityRecord[] {
  const placed = interleaveActivityRecords(modelMessagesToUIMessages([...thread]), [...records]).reduce<ChatMessage[]>(
    (out, message) => {
      if (!isCallRow(message)) return [...out, message]
      const start = replyStart(out, out.length)
      return [...out.slice(0, start), message, ...out.slice(start)]
    },
    [],
  )
  return records.map((record) =>
    CALL_ROW_TYPES.includes(record.activityType)
      ? {...record, index: placed.findIndex((message) => message.id === record.id)}
      : record,
  )
}
