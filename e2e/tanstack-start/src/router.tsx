import {createRouter as createTanStackRouter} from '@tanstack/react-router'
import {routeTree} from './routeTree.gen'

if (typeof document !== 'undefined') {
  document.body.append(
    Object.assign(document.createElement('p'), {
      textContent: '__CONCIV_API_BASE__' in window ? 'conciv ran before this app' : 'this app ran before conciv',
    }),
  )
}

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
  })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
