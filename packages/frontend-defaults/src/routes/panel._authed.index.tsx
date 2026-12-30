import {SessionId} from '@conciv/types/chat-types'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {createFileRoute, redirect} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/_authed/')({
  beforeLoad: () => {
    const sessionId = SessionId.parse(`ses_${crypto.randomUUID()}`)
    throw redirect({
      state: SYSTEM_MOVE,
      to: '/panel/$sessionId',
      params: {sessionId},
      search: (prev) => ({...prev, new: sessionId}),
      replace: true,
    })
  },
})
