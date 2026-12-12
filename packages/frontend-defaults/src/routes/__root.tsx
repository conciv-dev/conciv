import {createRootRouteWithContext, retainSearchParams, stripSearchParams} from '@tanstack/solid-router'
import type {ConcivRouterContext} from '../router.js'
import {sessionPickerSearchSchema} from '../lib/session-search-schemas.js'

export const Route = createRootRouteWithContext<ConcivRouterContext>()({
  validateSearch: sessionPickerSearchSchema,
  search: {
    middlewares: [
      stripSearchParams({sessionSearch: '', allProjects: false}),
      retainSearchParams(['open', 'sessionSearch', 'allProjects', 'core', 'settings']),
    ],
  },
})
