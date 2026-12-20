import {useMatchRoute, useRouterState, type AnyRouter} from '@tanstack/solid-router'
import type {SYSTEM_MOVE} from '@internal/storage-history'

export function usePanelShutterOpen(): () => boolean {
  return useRouterState({select: (state) => state.location.search.open === true})
}

export function usePanelOpen(): () => boolean {
  const matchRoute = useMatchRoute()
  const routerPending = useRouterState({select: (state) => state.status === 'pending'})
  const shutterOpen = usePanelShutterOpen()
  const pending = matchRoute({to: '/panel', fuzzy: true, pending: true})
  const settled = matchRoute({to: '/panel', fuzzy: true})
  return () => Boolean(routerPending() ? pending() : settled()) && shutterOpen()
}

export function openPanelOnSession(
  router: AnyRouter,
  input: {sessionId: string; state?: typeof SYSTEM_MOVE},
): Promise<void> {
  return router.navigate({
    to: '/panel/$sessionId',
    params: {sessionId: input.sessionId},
    search: {open: true},
    state: input.state,
  })
}

export function openPanelHere(router: AnyRouter, state?: typeof SYSTEM_MOVE): Promise<void> {
  const open: true = true
  return router.navigate({
    to: '.',
    search: (prev: Record<string, unknown>) => ({...prev, open}),
    replace: true,
    state,
  })
}

export function closePanelAddress(router: AnyRouter): Promise<void> {
  return router.navigate({
    to: '.',
    search: (prev: Record<string, unknown>) => ({...prev, open: undefined}),
    replace: true,
  })
}
