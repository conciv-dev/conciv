import {createFileRoute, notFound, redirect, retainSearchParams} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {ORPCError} from '@orpc/client'
import {panelSessionSearchSchema} from '../lib/session-search-schemas.js'

export const Route = createFileRoute('/panel/_authed/$sessionId')({
  validateSearch: panelSessionSearchSchema,
  search: {middlewares: [retainSearchParams(['new'])]},
  beforeLoad: async ({context, params, search}) => {
    if (search.new === params.sessionId) return {newChat: true}
    const resolved = await context.conciv.queryClient
      .ensureQueryData({
        ...context.conciv.rpc.utils.sessions.resolve.queryOptions({input: {id: params.sessionId}}),
        networkMode: 'always',
        retry: false,
      })
      .catch((error: unknown) => {
        if (!(error instanceof ORPCError && error.code === 'NOT_FOUND')) throw error
        if (context.conciv.sessions.deleted(params.sessionId)) return {sessionId: params.sessionId}
        throw notFound({routeId: '/panel/_authed'})
      })
    if (resolved.sessionId === params.sessionId) return {newChat: false}
    throw redirect({state: SYSTEM_MOVE, to: '/panel/$sessionId', params: {sessionId: resolved.sessionId}})
  },
  loader: async ({context, params}) => {
    if (context.newChat) return
    await context.conciv.queryClient
      .ensureQueryData(context.conciv.rpc.utils.sessions.get.queryOptions({input: {sessionId: params.sessionId}}))
      .catch((error: unknown) =>
        context.conciv.log.error({
          message: 'the session did not load before the panel',
          action: 'sessions',
          sessionId: params.sessionId,
          error,
        }),
      )
  },
})
