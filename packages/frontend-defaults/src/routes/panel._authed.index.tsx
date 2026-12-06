import {createFileRoute, redirect} from '@tanstack/solid-router'
import {newestSessionId} from '../app/warm-session.js'

export const Route = createFileRoute('/panel/_authed/')({
  beforeLoad: async ({context}) => {
    const sessionId = await newestSessionId(context.queryClient, context.data)
    throw redirect({to: '/panel/$sessionId', params: {sessionId}, search: true})
  },
})
