import {createFileRoute, redirect, retainSearchParams} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {quickSearchSchema} from '../lib/quick-search-schemas.js'
import {ensureLoggedIn} from '../app/engine-login.js'
import {newestSessionId} from '../app/warm-session.js'

export const Route = createFileRoute('/quick')({
  validateSearch: quickSearchSchema,
  search: {middlewares: [retainSearchParams(['from'])]},
  beforeLoad: async (input) => {
    if (!input.context.conciv.settings.quickTerminal.enabled) throw redirect({state: SYSTEM_MOVE, to: '/'})
    await ensureLoggedIn(input)
    if (input.search.panes.some((id) => !input.context.conciv.sessions.sessionDeleted(id))) return
    const sessionId = await newestSessionId(input.context.conciv.queryClient, input.context.conciv.rpc.utils)
    throw redirect({state: SYSTEM_MOVE, to: '/quick', search: (prev) => ({...prev, panes: [sessionId], focus: 0})})
  },
})
