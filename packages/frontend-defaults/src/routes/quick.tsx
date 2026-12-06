import {createFileRoute, redirect, retainSearchParams} from '@tanstack/solid-router'
import {quickSearchSchema} from '../lib/quick-search-schemas.js'
import {ensureLoggedIn} from '../app/engine-login.js'
import {newestSessionId} from '../app/warm-session.js'

export const Route = createFileRoute('/quick')({
  validateSearch: quickSearchSchema,
  search: {middlewares: [retainSearchParams(['from'])]},
  beforeLoad: async (input) => {
    if (!input.context.settings.quickTerminal.enabled) throw redirect({to: '/'})
    await ensureLoggedIn(input)
    if (input.search.panes.some((id) => !input.context.data.sessionDeleted(id))) return
    const sessionId = await newestSessionId(input.context.queryClient, input.context.data)
    throw redirect({to: '/quick', search: (prev) => ({...prev, panes: [sessionId], focus: 0})})
  },
})
