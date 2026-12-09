import {createMemo, type Accessor} from 'solid-js'
import {linkOptions, useLocation, useMatch, useRouter, type RegisteredRouter} from '@tanstack/solid-router'
import {settingsSearchSchema} from '../settings/settings-search-schemas.js'

export function viewLinkOptions(sessionId: string, view: string) {
  if (view === 'chat') return linkOptions({to: '/panel/$sessionId', params: {sessionId}})
  return linkOptions({to: '/panel/$sessionId/$view', params: {sessionId, view}})
}

export function useSettingsExitLink() {
  return useMatch({
    from: '/panel/_authed/$sessionId/settings',
    shouldThrow: false,
    select: (match) => viewLinkOptions(match.params.sessionId, match.search.from ?? 'chat'),
  })
}

export function useSettingsReturnView(): Accessor<string> {
  const router = useRouter()
  const pathname = useLocation({select: (location) => location.pathname})
  const settingsFrom = useMatch({
    from: '/panel/_authed/$sessionId/settings',
    shouldThrow: false,
    select: (match) => match.search.from ?? 'chat',
  })
  return createMemo(
    () =>
      settingsFrom() ??
      router
        .matchRoutes(pathname())
        .flatMap((match) => (match.routeId === '/panel/_authed/$sessionId/$view' ? [match.params.view] : []))[0] ??
      'chat',
  )
}

export function latestSettingsExitLink(router: RegisteredRouter) {
  return router
    .matchRoutes(router.latestLocation)
    .flatMap((match) =>
      match.routeId === '/panel/_authed/$sessionId/settings'
        ? [viewLinkOptions(match.params.sessionId, settingsSearchSchema.parse(match.search).from ?? 'chat')]
        : [],
    )
    .at(0)
}
