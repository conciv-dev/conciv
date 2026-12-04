import {useMatch, useRouter} from '@tanstack/solid-router'

export function useLeaveSettings(): () => void {
  const router = useRouter()
  const settings = useMatch({from: '/panel/_authed/$sessionId/settings', shouldThrow: false})
  return () => {
    const open = settings()
    if (!open) return
    const before = (open.search.entered ?? 0) - 1
    if (before >= 0) return router.history.go(Math.min(before - router.history.location.state.__TSR_index, -1))
    void router.navigate({to: '/panel/$sessionId', params: {sessionId: open.params.sessionId}, replace: true})
  }
}
