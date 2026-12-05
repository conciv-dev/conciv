import {useMatchRoute, useRouterState, type RegisteredRouter, type UseMatchRouteOptions} from '@tanstack/solid-router'

export function useLatestMatchRoute() {
  const matchRoute = useMatchRoute()
  const navigating = useRouterState({select: (state) => state.status === 'pending'})
  return <
    const TFrom extends string = string,
    const TTo extends string | undefined = undefined,
    const TMaskFrom extends string = TFrom,
    const TMaskTo extends string = '',
  >(
    options: UseMatchRouteOptions<RegisteredRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
  ) => {
    const pending = matchRoute({...options, pending: true})
    const settled = matchRoute(options)
    return () => (navigating() ? pending() : settled())
  }
}
