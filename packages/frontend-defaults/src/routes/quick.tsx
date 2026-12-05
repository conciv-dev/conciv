import {createFileRoute, redirect, retainSearchParams} from '@tanstack/solid-router'
import {quickSearchSchema} from '../lib/quick-search-schemas.js'
import {ensureLoggedIn} from '../app/engine-login.js'

export const Route = createFileRoute('/quick')({
  validateSearch: quickSearchSchema,
  search: {middlewares: [retainSearchParams(['from'])]},
  beforeLoad: async (input) => {
    if (!input.context.settings.quickTerminal.enabled) throw redirect({to: '/'})
    await ensureLoggedIn(input)
  },
})
