import {createFileRoute, redirect, retainSearchParams} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {quickSearchSchema} from '../lib/quick-search-schemas.js'
import {ensureLoggedIn} from '../app/login-provider.js'
import {SessionId} from '@conciv/types/chat-types'

export const Route = createFileRoute('/quick')({
  validateSearch: quickSearchSchema,
  search: {middlewares: [retainSearchParams(['from'])]},
  beforeLoad: async (input) => {
    if (!input.context.conciv.settings.quickTerminal.enabled) throw redirect({state: SYSTEM_MOVE, to: '/'})
    await ensureLoggedIn(input)
    if (input.search.panes.some((id) => !input.context.conciv.sessions.deleted(id))) return
    const sessionId = SessionId.parse(`ses_${crypto.randomUUID()}`)
    throw redirect({state: SYSTEM_MOVE, to: '/quick', search: (prev) => ({...prev, panes: [sessionId], focus: 0})})
  },
})
