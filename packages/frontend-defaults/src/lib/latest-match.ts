import {useMatchRoute, useRouterState, type RegisteredRouter, type UseMatchRouteOptions} from '@tanstack/solid-router'

export function latestMatch(opts: UseMatchRouteOptions<RegisteredRouter, string, string>): () => boolean {
  const matchRoute = useMatchRoute()
  const routerPending = useRouterState({select: (state) => state.status === 'pending'})
  const pending = matchRoute({...opts, pending: true})
  const settled = matchRoute(opts)
  return () => Boolean(routerPending() ? pending() : settled())
}
