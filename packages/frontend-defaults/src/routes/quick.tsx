import {createFileRoute, redirect, retainSearchParams, stripSearchParams} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {quickSearchSchema} from '../lib/quick-search-schemas.js'
import {ensureLoggedIn} from '../app/login-provider.js'
import {SessionId} from '@conciv/types/chat-types'
import {ORPCError} from '@orpc/client'

export const Route = createFileRoute('/quick')({
  validateSearch: quickSearchSchema,
  staticData: {shell: 'quick'},
  search: {middlewares: [retainSearchParams(['from']), stripSearchParams(['open'])]},
  beforeLoad: async (input) => {
    if (input.search.open === true)
      throw redirect({state: SYSTEM_MOVE, replace: true, to: '/quick', search: {...input.search, open: undefined}})
    if (!input.context.conciv.settings.quickTerminal.enabled) throw redirect({state: SYSTEM_MOVE, to: '/'})
    await ensureLoggedIn(input)
    const panes = input.search.panes.filter((id) => !input.context.conciv.sessions.deleted(id))
    if (panes.length > 0) return {panes}
    const sessionId = SessionId.parse(`ses_${crypto.randomUUID()}`)
    throw redirect({state: SYSTEM_MOVE, to: '/quick', search: (prev) => ({...prev, panes: [sessionId], focus: 0})})
  },
  loader: async ({context}) => {
    await Promise.all(
      context.panes.map((sessionId) =>
        context.conciv.queryClient
          .query({...context.conciv.rpc.utils.sessions.get.queryOptions({input: {sessionId}}), staleTime: 'static'})
          .catch((error: unknown) => {
            if (!(error instanceof ORPCError && error.code === 'NOT_FOUND')) throw error
          }),
      ),
    )
  },
})
