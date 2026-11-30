import * as Sentry from '@sentry/tanstackstart-react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {createRouter as createTanStackRouter} from '@tanstack/react-router'
import {routeTree} from './routeTree.gen'
import {NotFound} from '@/components/not-found'
import {sentryOptions} from '@/lib/sentry-options'
import {createPanelCommands} from '@/lib/panel-commands'

export function getRouter() {
  const queryClient = new QueryClient()
  let firstRender = true
  const restoreScroll = (): boolean => {
    const keepReaderScroll = firstRender && scrollY > 0
    firstRender = false
    return !keepReaderScroll
  }

  const router = createTanStackRouter({
    routeTree,
    context: {panelCommands: createPanelCommands()},
    defaultPreload: 'intent',
    scrollRestoration: restoreScroll,
    defaultNotFoundComponent: NotFound,
    Wrap: ({children}) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
  })

  if (router.isServer) return router
  if (window.self !== window.top) Sentry.init({...sentryOptions(), tracesSampleRate: 0})
  else Sentry.init({...sentryOptions(), integrations: [Sentry.tanstackRouterBrowserTracingIntegration(router)]})

  return router
}
