import {createFileRoute, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'

export const Route = createFileRoute('/panel/_authed/latest')({
  beforeLoad: async ({context}) => {
    const {sessionId} = await context.rpc.sessions.resolve({})
    throw redirect({state: SYSTEM_MOVE, to: '/panel/$sessionId', params: {sessionId}, replace: true})
  },
})
