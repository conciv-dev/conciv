import {randomUUID} from 'node:crypto'
import type {EngineClient} from '@conciv/client'
import type {ReasoningEffort} from '@conciv/types/chat-types'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {permissionActivity, PermissionRowContentSchema} from '@conciv/types/permission-rows'
import {foldCodeModeRows, readRunTranscript, type RunTranscript} from '@conciv/types/code-mode-rows'
import {type ChatEvent, ChatEventType, codeModeActivity, CodeModeProgramSchema} from '@conciv/types/chat-event-types'

function programRows(messages: readonly ChatMessage[]) {
  return messages.flatMap((message) =>
    message.role === 'activity'
      ? message.parts.flatMap((part) =>
          part.type === 'activity' && part.activityType === codeModeActivity.activityType
            ? [{id: message.id, program: CodeModeProgramSchema.parse(part.content)}]
            : [],
        )
      : [],
  )
}

export function streamedRows(events: readonly ChatEvent[]) {
  return events.flatMap((event) =>
    event.type === ChatEventType.ACTIVITY_SNAPSHOT && event.activityType === codeModeActivity.activityType
      ? [{id: event.messageId, program: CodeModeProgramSchema.parse(event.content)}]
      : [],
  )
}

export async function sendTurn(
  rpc: EngineClient,
  sessionId: string,
  text: string,
  pick: {model?: string; effort?: ReasoningEffort | null} = {},
): Promise<ChatEvent[]> {
  const runId = randomUUID()
  const messages = [{id: `${runId}-user`, role: 'user', content: text}]
  const events: ChatEvent[] = []
  for await (const event of await rpc.chat.send({sessionId, runId, messages, ...pick})) events.push(event)
  return events
}

export async function hydratedRows(rpc: EngineClient, sessionId: string) {
  return programRows((await rpc.chat.hydrate({sessionId})).messages)
}

export async function approvalRows(rpc: EngineClient, sessionId: string) {
  return (await rpc.chat.hydrate({sessionId})).messages.flatMap((message) =>
    message.role === 'activity'
      ? message.parts.flatMap((part) =>
          part.type === 'activity' && part.activityType === permissionActivity.activityType
            ? [PermissionRowContentSchema.parse(part.content)]
            : [],
        )
      : [],
  )
}

export function isPendingAskRow(event: ChatEvent): boolean {
  return (
    event.type === ChatEventType.ACTIVITY_SNAPSHOT &&
    event.activityType === permissionActivity.activityType &&
    PermissionRowContentSchema.safeParse(event.content).data?.status === 'pending'
  )
}

export function askedCallIds(events: readonly ChatEvent[]): string[] {
  return events.flatMap((event) => {
    if (event.type !== ChatEventType.ACTIVITY_SNAPSHOT || event.activityType !== permissionActivity.activityType)
      return []
    const row = PermissionRowContentSchema.safeParse(event.content).data
    return row?.status === 'pending' && row.detail.toolCallId !== undefined ? [row.detail.toolCallId] : []
  })
}

export async function readFoldedRun(
  rpc: EngineClient,
  call: {sessionId: string; toolCallId: string},
): Promise<{transcript: RunTranscript | null; programRows: number}> {
  const {messages} = await rpc.chat.hydrate({sessionId: call.sessionId})
  const folded = foldCodeModeRows(messages)
  const [parent] = folded.flatMap((message) =>
    message.parts.flatMap((part) => (part.type === 'tool-call' && part.id === call.toolCallId ? [part] : [])),
  )
  return {transcript: parent === undefined ? null : readRunTranscript(parent), programRows: programRows(folded).length}
}
