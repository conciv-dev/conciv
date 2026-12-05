import {createFileRoute, redirect} from '@tanstack/solid-router'
import {SYSTEM_MOVE} from '@internal/storage-history'
import {QuickSearchSchema} from '../lib/quick-search.js'
import {ensureLoggedIn} from '../app/engine-login.js'

export const Route = createFileRoute('/quick')({
  validateSearch: QuickSearchSchema,
  beforeLoad: async (input) => {
    if (!input.context.settings.quickTerminal.enabled) throw redirect({state: SYSTEM_MOVE, to: '/'})
    await ensureLoggedIn(input)
  },
})
