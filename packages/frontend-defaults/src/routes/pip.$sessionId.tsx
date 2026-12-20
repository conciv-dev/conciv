import {createFileRoute} from '@tanstack/solid-router'
import {ORPCError} from '@orpc/client'
import {ensureLoggedIn} from '../app/login-provider.js'

export const Route = createFileRoute('/pip/$sessionId')({
  staticData: {shell: 'pip'},
  beforeLoad: ensureLoggedIn,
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
