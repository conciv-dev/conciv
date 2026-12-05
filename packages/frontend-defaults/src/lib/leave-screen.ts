import type {RegisteredRouter} from '@tanstack/solid-router'

export function leaveScreen(router: RegisteredRouter, sessionId: string | null | undefined): void {
  if (sessionId) {
    void router.navigate({to: '/panel/$sessionId', params: {sessionId}, search: {open: true}})
    return
  }
  void router.navigate({to: '/panel/latest', search: {open: true}})
}
