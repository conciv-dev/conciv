import {sandboxApprovalActivity, type StreamChunk} from '@tanstack/ai'
import {z} from 'zod'
import {isMetadataRecord, type ChatMessage, type ChatPart, type ToolCallPart} from './chat-message-types.js'

export type ApprovalAsk = {
  approvalId: string
  toolCallId: string
  toolName: string
  input: unknown
  permission?: {always: boolean}
}

export type PermissionAsked = {
  requestId: string
  sessionId: string
  title: string
  toolCallId?: string
  input: Record<string, unknown>
  always: boolean
}

export type PermissionEvent =
  | {type: 'asked'; ask: PermissionAsked}
  | {type: 'replied'; requestId: string; reply: 'once' | 'always' | 'reject'}
  | {type: 'cancelled'; requestId: string}

export type PermissionRows = Readonly<Record<string, PermissionAsked>>

export type PermissionRow = {sessionId: string; chunk: StreamChunk}

export const PermissionRowContentSchema = z.object({
  approvalId: z.string().min(1),
  title: z.string(),
  status: z.enum(['pending', 'granted', 'denied']),
  detail: z.object({
    toolCallId: z.string().min(1).optional(),
    input: z.record(z.string(), z.unknown()),
    always: z.boolean(),
    reply: z.enum(['once', 'always']).optional(),
    ended: z.literal('cancelled').optional(),
  }),
})

export type PermissionRowContent = z.infer<typeof PermissionRowContentSchema>

export const permissionActivity = sandboxApprovalActivity

type Settled = Pick<PermissionRowContent['detail'], 'reply' | 'ended'>

export function permissionRowId(requestId: string): string {
  return `${permissionActivity.activityType}:${requestId}`
}

function snapshot(ask: PermissionAsked, status: PermissionRowContent['status'], settled: Settled): PermissionRow {
  const detail = {
    ...(ask.toolCallId === undefined ? {} : {toolCallId: ask.toolCallId}),
    input: ask.input,
    always: ask.always,
    ...settled,
  }
  return {
    sessionId: ask.sessionId,
    chunk: permissionActivity.snapshot(permissionRowId(ask.requestId), {
      approvalId: ask.requestId,
      title: ask.title,
      status,
      detail,
    }),
  }
}

function settle(
  state: PermissionRows,
  requestId: string,
  status: PermissionRowContent['status'],
  settled: Settled,
): {state: PermissionRows; rows: PermissionRow[]} {
  const ask = state[requestId]
  if (ask === undefined) return {state, rows: []}
  const open = Object.fromEntries(Object.entries(state).filter(([id]) => id !== requestId))
  return {state: open, rows: [snapshot(ask, status, settled)]}
}

export function transitionPermission(
  state: PermissionRows,
  event: PermissionEvent,
): {state: PermissionRows; rows: PermissionRow[]} {
  switch (event.type) {
    case 'asked':
      return {state: {...state, [event.ask.requestId]: event.ask}, rows: [snapshot(event.ask, 'pending', {})]}
    case 'replied':
      return event.reply === 'reject'
        ? settle(state, event.requestId, 'denied', {})
        : settle(state, event.requestId, 'granted', {reply: event.reply})
    case 'cancelled':
      return settle(state, event.requestId, 'denied', {ended: 'cancelled'})
  }
}

function readRowContent(part: ChatPart): PermissionRowContent[] {
  if (part.type !== 'activity' || part.activityType !== permissionActivity.activityType) return []
  const content = PermissionRowContentSchema.safeParse(part.content)
  return content.success ? [content.data] : []
}

function readRows(messages: readonly ChatMessage[]): PermissionRowContent[] {
  return messages.flatMap((message) => (message.role === 'activity' ? message.parts.flatMap(readRowContent) : []))
}

export function pendingAsks(messages: readonly ChatMessage[]): ApprovalAsk[] {
  return readRows(messages)
    .filter((row) => row.status === 'pending')
    .map((row) => ({
      approvalId: row.approvalId,
      toolCallId: row.detail.toolCallId ?? row.approvalId,
      toolName: row.title,
      input: row.detail.input,
      permission: {always: row.detail.always},
    }))
}

function answeredReply(metadata: unknown): 'once' | 'always' | undefined {
  if (!isMetadataRecord(metadata) || !('permission' in metadata)) return undefined
  const permission = metadata.permission
  if (!isMetadataRecord(permission) || !('reply' in permission)) return undefined
  return permission.reply === 'always' || permission.reply === 'once' ? permission.reply : undefined
}

export function allowedReply(part: ToolCallPart): 'once' | 'always' | undefined {
  if (part.approval?.approved !== true) return undefined
  return answeredReply(part.metadata) ?? 'once'
}

function answeredPart(part: ToolCallPart, row: PermissionRowContent): ToolCallPart {
  const metadata = isMetadataRecord(part.metadata) ? part.metadata : {}
  return {
    ...part,
    approval: {id: row.approvalId, needsApproval: true, approved: row.status === 'granted'},
    ...(row.detail.reply === undefined ? {} : {metadata: {...metadata, permission: {reply: row.detail.reply}}}),
  }
}

export function foldPermissionRows(messages: readonly ChatMessage[]): ChatMessage[] {
  const answers = new Map(
    readRows(messages).flatMap((row): [string, PermissionRowContent][] =>
      row.status === 'pending' || row.detail.toolCallId === undefined ? [] : [[row.detail.toolCallId, row]],
    ),
  )
  if (answers.size === 0) return [...messages]
  const answer = (part: ChatPart): ChatPart => {
    if (part.type !== 'tool-call') return part
    const row = answers.get(part.id)
    return row === undefined ? part : answeredPart(part, row)
  }
  return messages.map((message) =>
    message.parts.some((part) => part.type === 'tool-call' && answers.has(part.id))
      ? {...message, parts: message.parts.map(answer)}
      : message,
  )
}
