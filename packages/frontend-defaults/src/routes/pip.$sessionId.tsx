import {createFileRoute} from '@tanstack/solid-router'
import {ORPCError} from '@orpc/client'
import {ensureLoggedIn} from '../app/login-provider.js'

export const Route = createFileRoute('/pip/$sessionId')({
  beforeLoad: ensureLoggedIn,
  loader: ({context, params}) =>
    context.conciv.queryClient
      .fetchQuery(context.conciv.rpc.utils.sessions.get.queryOptions({input: {sessionId: params.sessionId}}))
      .catch((error: unknown) => {
        if (error instanceof ORPCError && error.code === 'NOT_FOUND') return undefined
        throw error
      }),
})
