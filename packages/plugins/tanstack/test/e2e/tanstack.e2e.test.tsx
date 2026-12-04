import {describe, expect} from 'vitest'
import '@tanstack/react-router-devtools'
import '@tanstack/react-query-devtools'
import {test} from '@conciv/backend-test-utils'
import {screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {createFakeEngine} from '@internal/test-utils'
import {createExtensionTester, renderInTestApp, useFakeEngine} from '@internal/frontend-test-utils'
import {renderTestApp} from '@internal/frontend-test-utils/app'
import {pageTestPlugin} from '@internal/plugin-page/test-utils'
import tanstack from '../../src/plugin-experimental.js'

describe('the TanStack cards', () => {
  test('the route manifest card opens by default, counts and lists the routes, and the server-function card opens by default and says there are no calls yet', async () => {
    const card = (tool: string, output: unknown) => ({
      tool,
      input: {},
      metadata: {},
      status: 'completed',
      output: JSON.stringify(output),
    })
    await createExtensionTester({plugins: [{id: '@conciv/plugin-tanstack', plugin: tanstack}]}).renderToolCards(
      card('tanstack_route_manifest', [
        {path: '/', kind: 'layout', dynamic: false, file: '/workspace/src/routes/__root'},
        {path: '/plants/$plantId', kind: 'page', dynamic: true, file: '/workspace/src/routes/plants.$plantId.tsx'},
      ]),
      card('tanstack_server_fn_trace', {traces: [], functions: []}),
    )

    const cards = screen.getByRole('list', {name: 'Tool cards'})
    const manifest = within(cards).getByRole('button', {name: /Read the route manifest/, expanded: true})
    expect(within(manifest).getByText('Read the route manifest')).toBeVisible()
    expect(within(manifest).getByText('2 routes')).toBeVisible()
    expect(within(cards).getByText('/plants/$plantId')).toBeVisible()
    const calls = within(cards).getByRole('button', {name: /Read the server-function calls/, expanded: true})
    expect(within(calls).getByText('Read the server-function calls')).toBeVisible()
    expect(within(calls).getByText('no calls')).toBeVisible()
    expect(within(cards).getByText('No server-fn calls')).toBeVisible()
  })
})

describe('the agent finds the tab through the TanStack plugin', () => {
  test('the TanStack tab list names the focused tab', async ({createEngine}) => {
    const engine = await createEngine({plugins: ['@conciv/plugin-tanstack']}, {plugins: ['@internal/plugin-page']})
    const served = await engine.event('rpc.experimental.page.permissions.synced', {
      data: {sessionId: engine.session.id, allow: true},
    })
    const focusedTab = {data: {sessionID: engine.session.id, tab: {focused: true}}}
    const openedFocused = await engine.event('tab.opened', focusedTab)
    const updatedFocused = await engine.event('tab.updated', focusedTab)
    await renderTestApp({
      engine,
      plugins: [pageTestPlugin],
    })
    await served.arrived
    await Promise.race([openedFocused.arrived, updatedFocused.arrived])

    expect(await engine.session.tool('tanstack_tabs_list').call({})).toMatchObject({
      tabs: [{focused: true, visible: true}],
    })
  })
})

describe("the app's own TanStack devtools in the pane", () => {
  test('no tab lists on a page with neither a router nor a query client, then the app mounts a loading screen and still none lists, then the same root renders its providers, both tabs list, and they open on its routes and cached queries', async () => {
    const user = userEvent.setup()
    const engine = useFakeEngine(
      createFakeEngine({
        plugins: {'experimental.tanstack': {devtools: () => ({router: true, query: true, base: '/'})}},
      }),
    )
    await renderInTestApp({engine, plugins: [pageTestPlugin, {id: '@conciv/plugin-tanstack', plugin: tanstack}]})

    expect(screen.queryByRole('tab', {name: 'Router'})).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', {name: 'Query'})).not.toBeInTheDocument()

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
    app.render(createElement('p', null, 'Loading the shop'))
    expect(await screen.findByText('Loading the shop')).toBeVisible()
    expect(screen.queryByRole('tab', {name: 'Router'})).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', {name: 'Query'})).not.toBeInTheDocument()

    app.render(createElement(QueryClientProvider, {client: queryClient}, createElement(RouterProvider, {router})))
    expect(await screen.findByText('The plant shop')).toBeVisible()

    const routerTab = await screen.findByRole('tab', {name: 'Router'})
    expect(await screen.findByRole('tab', {name: 'Query'})).toBeVisible()

    await user.click(routerTab)
    const routerPanel = await screen.findByRole('tabpanel', {name: 'Router'})
    const [route] = await within(routerPanel).findAllByText('/plants')
    expect(route).toBeVisible()

    await user.click(screen.getByRole('tab', {name: 'Query'}))
    const queryPanel = await screen.findByRole('tabpanel', {name: 'Query'})
    expect(await within(queryPanel).findByText('["plants"]')).toBeVisible()
    app.unmount()
    container.remove()
  })
})
