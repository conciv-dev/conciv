import {useMatch, useRouter} from '@tanstack/solid-router'

export function useLeaveSettings(): () => void {
  const router = useRouter()
  const settings = useMatch({from: '/panel/_authed/$sessionId/settings', shouldThrow: false})
  return () => {
    const open = settings()
    if (!open) return
    const {sessionId} = open.params
    const view = open.search.from
    if (view === undefined || view === 'chat')
      return void router.navigate({to: '/panel/$sessionId', params: {sessionId}, replace: true})
    void router.navigate({to: '/panel/$sessionId/$view', params: {sessionId, view}, replace: true})
  }
}
