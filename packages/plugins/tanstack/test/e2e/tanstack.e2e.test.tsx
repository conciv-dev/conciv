import {describe, expect} from 'vitest'
import {test} from '@conciv/backend-test-utils'
import {cleanup, screen, within} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {z} from 'zod'
import {createFakeEngine} from '@internal/test-utils'
import {createExtensionTester, renderInTestApp, useFakeEngine} from '@internal/frontend-test-utils'
import {renderTestApp, servePluginBundle} from '@internal/frontend-test-utils/app'
import {pageTestPlugin} from '@internal/plugin-page/test-utils'
import tanstack from '../../src/plugin-experimental.js'
import {devtoolsHandlers} from '../utils/devtools-buttons.js'
import {startPlainPlantShop, startPlantShop} from '../utils/plant-shop.js'

describe('the TanStack cards', () => {
  test('the route manifest card opens by default, counts and lists the routes, and the server-function card opens by default and says there are no calls yet', async () => {
    const card = (tool: string, output: unknown) => ({
      tool,
      input: {},
      metadata: {},
      status: 'completed',
      output: JSON.stringify(output),
    })
    await createExtensionTester({
      engine: useFakeEngine(createFakeEngine({plugins: {'experimental.tanstack': devtoolsHandlers()}})),
      plugins: [{id: '@conciv/plugin-tanstack', plugin: tanstack}],
    }).renderToolCards(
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
  test('no tab lists on a page with neither a router nor a query client and nothing is requested, then the app mounts, both tabs list, still with nothing requested, and they open on its routes and cached queries', async () => {
    const user = userEvent.setup()
    const requests = async () =>
      z.object({requests: z.number()}).parse(await (await fetch('/__conciv-tanstack-devtools-requests')).json())
        .requests
    const engine = useFakeEngine(createFakeEngine({plugins: {'experimental.tanstack': devtoolsHandlers()}}))
    await renderInTestApp({engine, plugins: [pageTestPlugin, {id: '@conciv/plugin-tanstack', plugin: tanstack}]})

    expect(screen.queryByRole('tab', {name: 'Router'})).not.toBeInTheDocument()
    expect(screen.queryByRole('tab', {name: 'Query'})).not.toBeInTheDocument()
    expect(await requests()).toBe(0)

    const shop = await startPlantShop()
    shop.render(() => null)
    expect(await screen.findByText('The plant shop')).toBeVisible()

    const routerTab = await screen.findByRole('tab', {name: 'Router'})
    expect(await screen.findByRole('tab', {name: 'Query'})).toBeVisible()
    expect(await requests()).toBe(0)

    await user.click(routerTab)
    const routerPanel = await screen.findByRole('tabpanel', {name: 'Router'})
    const [route] = await within(routerPanel).findAllByText('/plants')
    expect(route).toBeVisible()

    await user.click(screen.getByRole('tab', {name: 'Query'}))
    const queryPanel = await screen.findByRole('tabpanel', {name: 'Query'})
    expect(await within(queryPanel).findByText('["plants"]')).toBeVisible()
    expect(await requests()).toBeGreaterThan(0)
  })
})

describe("the app's own floating TanStack devtools", () => {
  const TANSTACK_BUILD = {
    id: 'tanstack',
    dist: import.meta.glob<string>(['../../dist/*.cjs', '../../dist/*.cjs.manifest.json'], {
      query: '?raw',
      import: 'default',
    }),
  }

  function devtoolsEngine() {
    return useFakeEngine(
      createFakeEngine(servePluginBundle(TANSTACK_BUILD, {plugins: {'experimental.tanstack': devtoolsHandlers()}})),
    )
  }

  const FLIGHT_PLUGINS = [pageTestPlugin]

  test("with the widget minimized the Router button stays, it flies into the Router tab when the widget opens, the Query button that mounts later flies into the Query tab, the toast brings the Router button back, TanStack's settings page shows and hides each button, and a new shell with an empty localStorage keeps those choices from the engine and flies neither again", async () => {
    const user = userEvent.setup()
    const {createElement} = await import('react')
    const {TanStackRouterDevtoolsInProd} = await import('@tanstack/react-router-devtools')
    const {ReactQueryDevtools} = await import('@tanstack/react-query-devtools/production')
    const engine = devtoolsEngine()
    await renderTestApp({engine, plugins: FLIGHT_PLUGINS, initialEntries: ['/panel/latest?open=true']})
    const shop = await startPlantShop()
    shop.render(() => null)
    expect(await screen.findByRole('tab', {name: 'Router'})).toBeVisible()
    await user.click(screen.getByRole('button', {name: 'Minimize conciv chat'}))

    shop.render((router) => [createElement(TanStackRouterDevtoolsInProd, {router, key: 'router'})])
    const routerButton = await screen.findByRole('button', {name: 'Open TanStack Router Devtools'})
    await user.hover(routerButton)
    expect(routerButton).toBeVisible()
    expect(screen.queryByText(/moved into conciv/)).not.toBeInTheDocument()

    await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
    const routerToast = await screen.findByRole('status', {name: 'TanStack Router devtools moved into conciv'})
    await expect.element(routerToast).toBeVisible()
    expect(routerButton).not.toBeVisible()

    shop.render((router) => [
      createElement(TanStackRouterDevtoolsInProd, {router, key: 'router'}),
      createElement(ReactQueryDevtools, {key: 'query'}),
    ])
    await expect.element(await screen.findByText('TanStack Query devtools moved into conciv')).toBeVisible()
    expect(screen.getByLabelText('Open Tanstack query devtools')).not.toBeVisible()

    await user.click(within(routerToast).getByRole('button', {name: "Show TanStack's button"}))
    await expect.element(routerButton).toBeVisible()

    await user.click(await screen.findByRole('link', {name: 'Settings'}))
    await user.click(await screen.findByRole('tab', {name: 'TanStack'}))
    const routerSwitch = await screen.findByRole('switch', {name: "Show TanStack Router's button"})
    const querySwitch = await screen.findByRole('switch', {name: "Show TanStack Query's button"})
    expect(routerSwitch).toBeChecked()
    expect(querySwitch).not.toBeChecked()
    await user.click(querySwitch)
    await expect.element(screen.getByLabelText('Open Tanstack query devtools')).toBeVisible()
    await user.click(routerSwitch)
    await expect.element(routerButton).not.toBeVisible()
    expect(querySwitch).toBeChecked()
    expect(routerSwitch).not.toBeChecked()

    cleanup()
    localStorage.clear()
    await renderTestApp({engine, plugins: FLIGHT_PLUGINS, initialEntries: ['/panel/latest?open=true']})
    await expect
      .element(screen.getByRole('button', {name: 'Open TanStack Router Devtools', hidden: true}))
      .not.toBeVisible()
    expect(screen.getByLabelText('Open Tanstack query devtools')).toBeVisible()
    expect(await screen.findByRole('tab', {name: 'Router'})).toBeVisible()
    expect(screen.queryByText(/moved into conciv/)).not.toBeInTheDocument()
  })

  test.for([
    {host: 'a TanStack Router app with Router and Query panels', router: true, tabs: 'Router and Query tabs'},
    {host: 'a plain React app with only a Query panel', router: false, tabs: 'Query tab'},
  ])(
    'on $host, the unified TanStack Devtools button flies into the listed tabs with one toast naming them, and the toast brings it back',
    async ({router, tabs}) => {
      const user = userEvent.setup()
      const {createElement} = await import('react')
      const {TanStackDevtools} = await import('@tanstack/react-devtools')
      const {TanStackRouterDevtoolsPanelInProd} = await import('@tanstack/react-router-devtools')
      const {ReactQueryDevtoolsPanel} = await import('@tanstack/react-query-devtools/production')
      const engine = devtoolsEngine()
      await renderTestApp({engine, plugins: FLIGHT_PLUGINS, initialEntries: ['/']})
      const queryPanel = {name: 'TanStack Query', render: createElement(ReactQueryDevtoolsPanel)}
      if (router) {
        const shop = await startPlantShop()
        shop.render((appRouter) =>
          createElement(TanStackDevtools, {
            plugins: [
              queryPanel,
              {name: 'TanStack Router', render: createElement(TanStackRouterDevtoolsPanelInProd, {router: appRouter})},
            ],
          }),
        )
      } else {
        const shop = await startPlainPlantShop()
        shop.render(createElement(TanStackDevtools, {plugins: [queryPanel]}))
      }
      const unifiedButton = await screen.findByRole('button', {name: 'Open TanStack Devtools'})
      expect(unifiedButton).toBeVisible()

      await user.click(await screen.findByRole('button', {name: 'Open conciv chat'}))
      const toast = await screen.findByRole('status', {name: 'TanStack Devtools moved into conciv'})
      await expect.element(within(toast).getByText(new RegExp(`conciv's ${tabs}\\.`))).toBeVisible()
      expect(screen.getAllByText(/moved into conciv/)).toHaveLength(1)
      expect(unifiedButton).not.toBeVisible()

      await user.click(within(toast).getByRole('button', {name: "Show TanStack's button"}))
      await expect.element(unifiedButton).toBeVisible()
    },
  )
})
