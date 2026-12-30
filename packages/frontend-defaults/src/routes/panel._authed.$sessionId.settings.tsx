import {settingsSearchSchema} from '../settings/settings-search-schemas.js'
import {createFileRoute, retainSearchParams, stripSearchParams} from '@tanstack/solid-router'

export const Route = createFileRoute('/panel/_authed/$sessionId/settings')({
  validateSearch: settingsSearchSchema,
  search: {middlewares: [stripSearchParams({scope: 'project'}), retainSearchParams(['scope', 'from'])]},
})
