import {createMemo, onCleanup, untrack, type Accessor} from 'solid-js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import type {ApprovalAsk} from '@conciv/types/permission-rows'
import type {AttentionNotice} from './attention.js'
import {useAttention} from '../shell/notice-context.js'
import type {LiveSessions} from './live-sessions.js'

type CoreAttention = {
  readonly liveSessions: LiveSessions
  readonly active: Accessor<string | null>
  readonly panelOpen: Accessor<boolean>
  readonly working: Accessor<boolean>
}

const REPLY_READY = 'conciv finished its reply'

function askNoticeId(ask: ApprovalAsk): string {
  return `ask:${ask.approvalId}`
}

function sameAsks(previous: readonly ApprovalAsk[], next: readonly ApprovalAsk[]): boolean {
  return previous.length === next.length && previous.every((ask, index) => ask.approvalId === next[index]?.approvalId)
}

export function followCoreAttention(input: CoreAttention): Accessor<readonly AttentionNotice[]> {
  const attention = useAttention()
  const asks = createMemo(() => {
    const sessionId = input.active()
    const pending = input.liveSessions.asksIn(sessionId)
    return pending.length > 0 ? {sessionId: sessionId ?? undefined, pending} : undefined
  })

  createKeyed(
    asks,
    ({sessionId, pending}) => {
      pending.forEach((ask) =>
        attention.notify({
          id: askNoticeId(ask),
          title: `${ask.toolName} needs your permission`,
          sessionId,
          until: 'settled',
        }),
      )
      onCleanup(() => {
        const still = untrack(asks)?.pending.map(askNoticeId) ?? []
        pending.map(askNoticeId).forEach((id) => still.includes(id) || attention.clear(id))
      })
    },
    {equals: (previous, next) => previous.sessionId === next.sessionId && sameAsks(previous.pending, next.pending)},
  )

  createKeyed(
    () => (input.working() ? (input.active() ?? undefined) : undefined),
    (sessionId) =>
      onCleanup(() => {
        if (untrack(input.panelOpen)) return
        attention.notify({id: `reply:${sessionId}`, title: REPLY_READY, sessionId, until: 'seen'})
      }),
  )

  createKeyed(
    () => (input.panelOpen() ? {sessionId: input.active()} : undefined),
    ({sessionId}) => attention.seen(sessionId),
    {equals: (previous, next) => previous.sessionId === next.sessionId},
  )

  return createMemo(() => (input.panelOpen() ? [] : attention.notices()))
}
