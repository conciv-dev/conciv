import {onTestFinished} from 'vitest'
import type {ReactNode} from 'react'
import type {AnyRouter} from '@tanstack/react-router'

export async function importDevtools() {
  const [devtools, router, query] = await Promise.all([
    import('@tanstack/react-devtools'),
    import('@tanstack/react-router-devtools'),
    import('@tanstack/react-query-devtools'),
  ])
  return {devtools, router, query}
}

export async function startPlantShop() {
  const {createElement} = await import('react')
  const {createRoot} = await import('react-dom/client')
  const {QueryClient, QueryClientProvider} = await import('@tanstack/react-query')
  const {Outlet, RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter} =
    await import('@tanstack/react-router')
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
  const queryClient = new QueryClient()
  queryClient.setQueryData(['plants'], ['Boston fern'])
  const container = document.createElement('div')
  document.body.append(container)
  const app = createRoot(container)
  onTestFinished(() => {
    app.unmount()
    container.remove()
  })
  return {
    renderLoading: () => app.render(createElement('p', null, 'Loading the shop')),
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
