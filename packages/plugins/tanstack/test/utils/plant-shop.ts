import {onTestFinished} from 'vitest'
import type {ReactNode} from 'react'
import type {AnyRouter} from '@tanstack/react-router'

async function mountPlantQueries() {
  const {createRoot} = await import('react-dom/client')
  const {QueryClient} = await import('@tanstack/react-query')
  const queryClient = new QueryClient()
  queryClient.setQueryData(['plants'], ['Boston fern'])
  const container = document.createElement('div')
  document.body.append(container)
  const app = createRoot(container)
  onTestFinished(() => {
    app.unmount()
    container.remove()
  })
  return {app, queryClient}
}

export async function startPlantShop() {
  const {createElement} = await import('react')
  const {QueryClientProvider} = await import('@tanstack/react-query')
  const {Outlet, RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter} =
    await import('@tanstack/react-router')
  const hostRouter = window.__TSR_ROUTER__
  onTestFinished(() => {
    window.__TSR_ROUTER__ = hostRouter
  })
  const rootRoute = createRootRoute({component: () => createElement(Outlet)})
  const plantsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/plants',
    component: () => createElement('p', null, 'The plant shop'),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([plantsRoute]),
    history: createMemoryHistory({initialEntries: ['/plants']}),
  })
  const {app, queryClient} = await mountPlantQueries()
  return {
    render: (devtools: (router: AnyRouter) => ReactNode) =>
      app.render(
        createElement(
          QueryClientProvider,
          {client: queryClient},
          createElement(RouterProvider, {router}),
          devtools(router),
        ),
      ),
  }
}

export async function startPlainPlantShop() {
  const {createElement} = await import('react')
  const {QueryClientProvider} = await import('@tanstack/react-query')
  const {app, queryClient} = await mountPlantQueries()
  return {
    render: (devtools: ReactNode) =>
      app.render(
        createElement(QueryClientProvider, {client: queryClient}, createElement('p', null, 'The plant shop'), devtools),
      ),
  }
}
