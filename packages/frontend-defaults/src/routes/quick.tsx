import {createFileRoute, redirect, retainSearchParams} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {quickSearchSchema} from '../lib/quick-search-schemas.js'
import {ensureLoggedIn} from '../app/login-provider.js'
import {SessionId} from '@conciv/types/chat-types'
import type {SessionMeta} from '@conciv/protocol'
import {ORPCError} from '@orpc/client'
import {isDeleted} from '../app/sessions-provider.js'

export const Route = createFileRoute('/quick')({
  validateSearch: quickSearchSchema,
  search: {middlewares: [retainSearchParams(['from'])]},
  beforeLoad: async (input) => {
    if (!input.context.conciv.settings.quickTerminal.enabled) throw redirect({state: SYSTEM_MOVE, to: '/'})
    await ensureLoggedIn(input)
    const {queryClient, rpc} = input.context.conciv
    if (input.search.panes.some((id) => !isDeleted(queryClient, rpc.utils, id))) return {panes: input.search.panes}
    const sessionId = SessionId.parse(`ses_${crypto.randomUUID()}`)
    throw redirect({state: SYSTEM_MOVE, to: '/quick', search: (prev) => ({...prev, panes: [sessionId], focus: 0})})
  },
  loader: async ({context}) => {
    const {queryClient, rpc} = context.conciv
    const found = await Promise.all(
      context.panes.map((sessionId) =>
        queryClient.fetchQuery(rpc.utils.sessions.get.queryOptions({input: {sessionId}})).catch((error: unknown) => {
          if (error instanceof ORPCError && error.code === 'NOT_FOUND') return undefined
          throw error
        }),
      ),
    )
    return new Map(
      found.filter((session): session is SessionMeta => session !== undefined).map((meta) => [meta.id, meta]),
    )
  },
})
