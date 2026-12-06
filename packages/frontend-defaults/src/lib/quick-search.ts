import {linkOptions, type RegisteredRouter} from '@tanstack/solid-router'
import {quickSearchSchema} from './quick-search-schemas.js'

export function quickSearchFor(paneIds: string[], focus: number): {panes: string[]; focus: number} {
  return {panes: paneIds, focus}
}

export function quickExitOptions(from: string | undefined) {
  if (from) return linkOptions({from: '/quick', href: from})
  return linkOptions({from: '/quick', to: '/', search: {open: undefined}})
}

export function latestQuickExitOptions(router: RegisteredRouter) {
  const from = router
    .matchRoutes(router.latestLocation)
    .flatMap((match) => (match.routeId === '/quick' ? [quickSearchSchema.parse(match.search).from] : []))
    .at(0)
  return quickExitOptions(from)
}
