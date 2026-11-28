import {createFileRoute, redirect} from '@tanstack/solid-router'
import {QuickSearchSchema} from '../lib/quick-search.js'

export const Route = createFileRoute('/quick')({
  validateSearch: QuickSearchSchema,
  beforeLoad: ({context}) => {
    if (!context.settings.quickTerminal.enabled) throw redirect({to: '/'})
  },
})
