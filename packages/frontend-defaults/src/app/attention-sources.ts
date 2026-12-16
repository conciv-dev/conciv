import {createMemo, createRenderEffect, mapArray, onCleanup, untrack, type Accessor} from 'solid-js'
import {createKeyed} from '@conciv/frontend-plugin-api'
import type {ApprovalAsk} from '@conciv/types/permission-rows'
import type {AttentionNotice} from './attention.js'
import {useAttention} from '../shell/notice-context.js'
import type {LiveSessions} from './live-sessions.js'

type CoreAttention = {
  readonly liveSessions: LiveSessions
  readonly routed: Accessor<string | null>
  readonly panelOpen: Accessor<boolean>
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
  const followSession = (sessionId: string) => {
    const asks = () => input.liveSessions.asksIn(sessionId)
    createKeyed(
      () => (asks().length > 0 ? asks() : undefined),
      (pending) => {
        pending.forEach((ask) =>
          attention.notify({
            id: askNoticeId(ask),
            title: `${ask.toolName} needs your permission`,
            sessionId,
            until: 'settled',
          }),
        )
        onCleanup(() => {
          const still = untrack(asks).map(askNoticeId)
          pending.map(askNoticeId).forEach((id) => still.includes(id) || attention.clear(id))
        })
      },
      {equals: sameAsks},
    )
    createKeyed(
      () => input.liveSessions.activityIn(sessionId) === 'running',
      () =>
        onCleanup(() => {
          if (untrack(input.panelOpen)) return
          attention.notify({id: `reply:${sessionId}`, title: REPLY_READY, sessionId, until: 'seen'})
        }),
    )
  }
  createRenderEffect(mapArray(input.liveSessions.live, followSession))

  createKeyed(
    () => (input.panelOpen() ? {sessionId: input.routed()} : undefined),
    ({sessionId}) => attention.seen(sessionId),
    {equals: (previous, next) => previous.sessionId === next.sessionId},
  )

  return createMemo(() => (input.panelOpen() ? [] : attention.notices()))
}
