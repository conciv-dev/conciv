import {useMatch, useRouter} from '@tanstack/solid-router'

export function useLeaveSettings(): () => void {
  const router = useRouter()
  const settings = useMatch({from: '/panel/_authed/$sessionId/settings', shouldThrow: false})
  return () => {
    const open = settings()
    if (!open) return
    const {sessionId} = open.params
    const view = open.search.from
    const settingsAt = router.matchRoutes(router.latestLocation).at(-1)?.pathname
    if (view === undefined || view === 'chat')
      return void router.navigate({
        to: '/panel/$sessionId',
        params: {sessionId},
        search: (previous) => ({...previous, settingsAt}),
        replace: true,
      })
    void router.navigate({
      to: '/panel/$sessionId/$view',
      params: {sessionId, view},
      search: (previous) => ({...previous, settingsAt}),
      replace: true,
    })
  }
}
