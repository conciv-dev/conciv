import {createFileRoute} from '@tanstack/solid-router'
import {ORPCError} from '@orpc/client'
import {ensureLoggedIn} from '../app/login-provider.js'

export const Route = createFileRoute('/pip/$sessionId')({
  beforeLoad: async (input) => {
    await ensureLoggedIn(input)
    return {
      sessionQuery: input.context.conciv.rpc.utils.sessions.get.queryOptions({
        input: {sessionId: input.params.sessionId},
      }),
    }
  },
  loader: async ({context}) => {
    await context.conciv.queryClient.query({...context.sessionQuery, staleTime: 'static'}).catch((error: unknown) => {
      if (!(error instanceof ORPCError && error.code === 'NOT_FOUND')) throw error
    })
  },
})
