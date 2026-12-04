import {createFileRoute, redirect} from '@tanstack/solid-router'
import {QuickSearchSchema} from '../lib/quick-search.js'
import {ensureLoggedIn} from '../app/engine-login.js'

export const Route = createFileRoute('/quick')({
  validateSearch: QuickSearchSchema,
  beforeLoad: async (input) => {
    if (!input.context.settings.quickTerminal.enabled) throw redirect({to: '/'})
    await ensureLoggedIn(input)
  },
})
