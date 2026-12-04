import {createFileRoute, redirect} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/_authed/latest')({
  beforeLoad: async ({context, preload}) => {
    if (preload) return
    const {sessionId} = await context.rpc.sessions.resolve({})
    throw redirect({to: '/panel/$sessionId', params: {sessionId}, replace: true})
  },
})
