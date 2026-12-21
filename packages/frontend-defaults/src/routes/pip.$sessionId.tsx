import {createFileRoute, stripSearchParams} from '@tanstack/solid-router'
import type {z} from 'zod'
import {sessionPickerSearchSchema} from '../lib/session-search-schemas.js'
import {ORPCError} from '@orpc/client'
import {ensureLoggedIn} from '../app/login-provider.js'

export const Route = createFileRoute('/pip/$sessionId')({
  search: {middlewares: [stripSearchParams<z.infer<typeof sessionPickerSearchSchema>>(['open'])]},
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
