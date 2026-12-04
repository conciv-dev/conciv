import type {RegisteredRouter} from '@tanstack/solid-router'

export function leaveSettings(router: RegisteredRouter, sessionId: string): void {
  if (router.history.canGoBack()) return router.history.back()
  void router.navigate({to: '/panel/$sessionId', params: {sessionId}, replace: true})
}
