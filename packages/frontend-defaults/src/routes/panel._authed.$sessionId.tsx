import {log} from 'evlog'
import {createFileRoute, redirect, retainSearchParams} from '@tanstack/solid-router'
import {ORPCError} from '@orpc/client'
import {panelSessionSearchSchema} from '../lib/session-search-schemas.js'

export const Route = createFileRoute('/panel/_authed/$sessionId')({
  validateSearch: panelSessionSearchSchema,
  search: {middlewares: [retainSearchParams(['settingsAt'])]},
  beforeLoad: async ({context, params, preload}) => {
    if (preload) return
    const resolved = await context.queryClient
      .ensureQueryData(context.data.utils.sessions.resolve.queryOptions({input: {id: params.sessionId}}))
      .catch((error: unknown) => {
        if (error instanceof ORPCError && error.code === 'NOT_FOUND')
          throw redirect({to: '/panel/latest', search: true, replace: true})
        throw error
      })
    if (resolved.sessionId === params.sessionId) return
    throw redirect({to: '/panel/$sessionId', params: {sessionId: resolved.sessionId}, replace: true})
  },
  loader: async ({context, params}) => {
    await context.queryClient
      .query({
        ...context.data.utils.sessions.get.queryOptions({input: {sessionId: params.sessionId}}),
        staleTime: 'static',
      })
      .catch((error: unknown) =>
        log.error({
          action: 'sessions',
          message: 'the session row did not load before the panel',
          sessionId: params.sessionId,
          error,
        }),
      )
  },
})
