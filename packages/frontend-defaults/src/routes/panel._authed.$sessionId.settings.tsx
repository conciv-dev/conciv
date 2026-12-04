import {createFileRoute, redirect, retainSearchParams, stripSearchParams} from '@tanstack/solid-router'
import {settingsSearchSchema} from '../settings/settings-search-schemas.js'

export const Route = createFileRoute('/panel/_authed/$sessionId/settings')({
  validateSearch: settingsSearchSchema,
  search: {middlewares: [stripSearchParams({scope: 'project'}), retainSearchParams(['scope', 'entered'])]},
  beforeLoad: ({search, location, preload}) => {
    if (preload || search.entered !== undefined) return
    throw redirect({to: '.', search: {...search, entered: location.state.__TSR_index}, replace: true, state: true})
  },
})
