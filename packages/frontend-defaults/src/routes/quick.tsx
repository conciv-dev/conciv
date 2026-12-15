import {createFileRoute, redirect, retainSearchParams} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {quickSearchSchema} from '../lib/quick-search-schemas.js'
import {ensureLoggedIn} from '../app/login-provider.js'
import {SessionId} from '@conciv/types/chat-types'
import {ORPCError} from '@orpc/client'
import {isDeleted} from '../app/sessions-provider.js'

export const Route = createFileRoute('/quick')({
  validateSearch: quickSearchSchema,
  search: {middlewares: [retainSearchParams(['from'])]},
  beforeLoad: async (input) => {
    if (!input.context.conciv.settings.quickTerminal.enabled) throw redirect({state: SYSTEM_MOVE, to: '/'})
    await ensureLoggedIn(input)
    const {queryClient, rpc} = input.context.conciv
    const paneQuery = (sessionId: string) => rpc.utils.sessions.get.queryOptions({input: {sessionId}})
    if (input.search.panes.some((id) => !isDeleted(queryClient, rpc.utils, id)))
      return {panes: input.search.panes, paneQuery}
    const sessionId = SessionId.parse(`ses_${crypto.randomUUID()}`)
    throw redirect({state: SYSTEM_MOVE, to: '/quick', search: (prev) => ({...prev, panes: [sessionId], focus: 0})})
  },
  loader: async ({context}) => {
    await Promise.all(
      context.panes.map((sessionId) =>
        context.conciv.queryClient
          .query({...context.paneQuery(sessionId), staleTime: 'static'})
          .catch((error: unknown) => {
            if (!(error instanceof ORPCError && error.code === 'NOT_FOUND')) throw error
          }),
      ),
    )
  },
})
