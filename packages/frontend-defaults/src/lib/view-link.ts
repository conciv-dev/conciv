import {linkOptions, useMatch} from '@tanstack/solid-router'

export function viewLinkOptions(sessionId: string, view: string) {
  if (view === 'chat') return linkOptions({to: '/panel/$sessionId', params: {sessionId}, replace: true})
  return linkOptions({to: '/panel/$sessionId/$view', params: {sessionId, view}, replace: true})
}

export function useSettingsExitLink() {
  return useMatch({
    from: '/panel/_authed/$sessionId/settings',
    shouldThrow: false,
    select: (match) => viewLinkOptions(match.params.sessionId, match.search.from ?? 'chat'),
  })
}
