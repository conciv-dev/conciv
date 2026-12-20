import {createFileRoute} from '@tanstack/solid-router'
import {ORPCError} from '@orpc/client'
import {ensureLoggedIn} from '../app/login-provider.js'
import {shellScreen} from '../lib/shell-screen.js'

export const Route = createFileRoute('/pip/$sessionId')({
  beforeLoad: async (input) => {
    await ensureLoggedIn(input)
    return shellScreen('pip')
  },
  loader: async ({context, params}) => {
    await context.conciv.queryClient
      .query({
        ...context.conciv.rpc.utils.sessions.get.queryOptions({input: {sessionId: params.sessionId}}),
        staleTime: 'static',
      })
      .catch((error: unknown) => {
        if (!(error instanceof ORPCError && error.code === 'NOT_FOUND')) throw error
      })
  },
})
