import {createFileRoute, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {ORPCError} from '@orpc/client'
import {panelSessionSearchSchema} from '../lib/session-search-schemas.js'

export const Route = createFileRoute('/panel/_authed/$sessionId')({
  validateSearch: panelSessionSearchSchema,
  beforeLoad: async ({context, params}) => {
    const resolved = await context.queryClient
      .ensureQueryData({
        ...context.data.utils.sessions.resolve.queryOptions({input: {id: params.sessionId}}),
        networkMode: 'always',
        retry: false,
      })
      .catch((error: unknown) => {
        if (error instanceof ORPCError && error.code === 'NOT_FOUND')
          throw redirect({state: SYSTEM_MOVE, to: '/panel', search: true})
        throw error
      })
    if (resolved.sessionId === params.sessionId) return
    throw redirect({state: SYSTEM_MOVE, to: '/panel/$sessionId', params: {sessionId: resolved.sessionId}})
  },
  loader: ({context, params}) =>
    context.queryClient
      .query({
        ...context.data.utils.sessions.get.queryOptions({input: {sessionId: params.sessionId}}),
        staleTime: 'static',
      })
      .then(
        (): {unloaded?: unknown} => ({}),
        (error: unknown) => ({unloaded: error}),
      ),
})
