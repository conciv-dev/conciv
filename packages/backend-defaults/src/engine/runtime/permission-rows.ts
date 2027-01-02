import {keyBy} from 'es-toolkit'
import type {EvlogError} from 'evlog'
import {Log} from '@internal/log/effect'
import {Effect, Ref, Schema} from 'effect'
import {SessionId} from '@conciv/types/chat-types'
import {Bus, Permission} from '@conciv/backend-app-api'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {type ChatEvent, ChatEventType} from '@conciv/types/chat-event-types'
import {
  permissionActivity,
  type PermissionEvent,
  PermissionRowContentSchema,
  permissionRowId,
  type PermissionRows,
  transitionPermission,
} from '@conciv/types/permission-rows'

const TITLE_LIMIT = 200

const isAsked = Schema.is(Permission.Event.Asked.data)
const isReplied = Schema.is(Permission.Event.Replied.data)
const isCancelled = Schema.is(Permission.Event.Cancelled.data)

type RowDeps = {
  show: (sessionId: SessionId, chunk: ChatEvent) => void
  store: (sessionId: SessionId, chunk: ChatEvent) => Effect.Effect<void, EvlogError>
}

function formatCardTitle(request: Permission.Request): string {
  const confirm = request.metadata?.confirm
  const title = typeof confirm === 'string' ? confirm : `${request.action} ${request.resources.join(', ')}`
  return title.length > TITLE_LIMIT ? `${title.slice(0, TITLE_LIMIT - 1)}…` : title
}

function readPermissionEvent(type: string, data: unknown): PermissionEvent | undefined {
  if (type === Permission.Event.Asked.type && isAsked(data))
    return {
      type: 'asked',
      ask: {
        requestId: data.id,
        sessionId: data.sessionId,
        title: formatCardTitle(data),
        ...(data.source === undefined ? {} : {toolCallId: data.source.id}),
        input: data.metadata ?? {},
        always: (data.save?.length ?? 0) > 0,
      },
    }
  if (type === Permission.Event.Replied.type && isReplied(data))
    return {type: 'replied', requestId: data.requestId, reply: data.reply}
  if (type === Permission.Event.Cancelled.type && isCancelled(data))
    return {type: 'cancelled', requestId: data.requestId}
  return undefined
}

export const followPermissionRows = Effect.fn('core.permissions.followRows')(function* (
  deps: RowDeps,
): Effect.fn.Return<Bus.Unsubscribe, never, Bus.Interface> {
  const bus = yield* Bus.Service
  const open = yield* Ref.make<PermissionRows>({})
  return yield* bus.listen((event) => {
    const permissionEvent = readPermissionEvent(event.type, event.data)
    if (permissionEvent === undefined) return Effect.void
    return Ref.modify(open, (state) => {
      const next = transitionPermission(state, permissionEvent)
      return [next.rows, next.state]
    }).pipe(
      Effect.flatMap((rows) =>
        Effect.forEach(rows, ({sessionId, chunk}) => {
          const parsed = SessionId.safeParse(sessionId)
          if (!parsed.success)
            return Log.error('[core] the permission row has an invalid session id', {
              event: event.type,
              cause: parsed.error,
            })
          const session = parsed.data
          const shown = {...chunk, timestamp: Date.now()}
          deps.show(session, shown)
          return deps.store(session, shown)
        }),
      ),
      Effect.catch((error) =>
        Log.error('[core] the permission row could not be saved', {
          event: event.type,
          cause: error,
        }),
      ),
      Effect.catchDefect((defect) =>
        Log.error('[core] the permission row could not be shown', {
          event: event.type,
          cause: defect,
        }),
      ),
    )
  })
})

export function deadRows(openIds: ReadonlySet<string>, messages: readonly ChatMessage[]): ChatEvent[] {
  return messages
    .flatMap((message) => (message.role === 'activity' ? message.parts : []))
    .flatMap((part) => {
      if (part.type !== 'activity' || part.activityType !== permissionActivity.activityType) return []
      const row = PermissionRowContentSchema.safeParse(part.content).data
      if (row === undefined || row.status !== 'pending' || openIds.has(row.approvalId)) return []
      return [
        permissionActivity.snapshot(permissionRowId(row.approvalId), {
          ...row,
          status: 'denied',
          detail: {...row.detail, ended: 'cancelled'},
        }),
      ]
    })
}

export function withRows(messages: readonly ChatMessage[], chunks: readonly ChatEvent[]): ChatMessage[] {
  const latest = keyBy(
    chunks.flatMap((chunk) => (chunk.type === ChatEventType.ACTIVITY_SNAPSHOT ? [chunk] : [])),
    (chunk) => chunk.messageId,
  )
  return messages.map((message) => {
    const chunk = latest[message.id]
    return chunk === undefined
      ? message
      : {...message, parts: [{type: 'activity', activityType: chunk.activityType, content: chunk.content}]}
  })
}
