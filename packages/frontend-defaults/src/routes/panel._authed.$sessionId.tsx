import {log} from 'evlog'
import {createFileRoute, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {z} from 'zod'
import {ORPCError} from '@orpc/client'

const panelSessionSearchSchema = z.object({
  popOut: z.literal('lost').optional().catch(undefined),
})

export const Route = createFileRoute('/panel/_authed/$sessionId')({
  validateSearch: panelSessionSearchSchema,
  beforeLoad: async ({context, params}) => {
    const resolved = await context.queryClient
      .ensureQueryData(context.data.utils.sessions.resolve.queryOptions({input: {id: params.sessionId}}))
      .catch((error: unknown) => {
        if (error instanceof ORPCError && error.code === 'NOT_FOUND')
          throw redirect({state: SYSTEM_MOVE, to: '/panel/latest', search: true, replace: true})
        throw error
      })
    if (resolved.sessionId === params.sessionId) return
    throw redirect({
      state: SYSTEM_MOVE,
      to: '/panel/$sessionId',
      params: {sessionId: resolved.sessionId},
      replace: true,
    })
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
