import {createFileRoute, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {newestSessionId} from '../app/warm-session.js'

export const Route = createFileRoute('/panel/_authed/')({
  beforeLoad: async ({context}) => {
    const sessionId = await newestSessionId(context.conciv.queryClient, context.conciv.rpc.utils)
    throw redirect({state: SYSTEM_MOVE, to: '/panel/$sessionId', params: {sessionId}, search: true})
  },
})
