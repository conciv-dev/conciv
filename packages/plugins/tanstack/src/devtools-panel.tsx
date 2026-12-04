import {createMemo, ErrorBoundary, lazy, onCleanup, onMount, Suspense, type Accessor, type JSX} from 'solid-js'
import {useQuery} from '@conciv/client'
import DatabaseIcon from 'lucide-solid/icons/database'
import RouteIcon from 'lucide-solid/icons/route'
import type {createElement, ReactNode} from 'react'
import type {createRoot} from 'react-dom/client'
import type {QueryClient} from '@tanstack/react-query'
import type {AnyRouter} from '@tanstack/react-router'
import type {TanStackRouterDevtoolsPanel} from '@tanstack/react-router-devtools'
import type {ReactQueryDevtoolsPanel} from '@tanstack/react-query-devtools'
import {createKeyed, Panel, type Context, type PanelTab} from '@conciv/frontend-plugin-api'
import {OpaqueUi, type InternalUi} from '@internal/frontend-app-api'
import type {ReactTree} from '@conciv/frontend-plugin-api/page'
import {findQueryClient} from './query-adapter.js'
import {failureMessage, findRouter} from './router-adapter.js'
import type {FlightTargets, Tab} from './devtools-flight-animation.js'
import {Definition, type DevtoolsAvailable} from './rpc.js'

const NARROW = "The devtools need more room. Drag the pane's edge to widen it."

const NONE: DevtoolsAvailable = {router: false, query: false, base: '/'}

type ReactModule = {readonly createElement: typeof createElement; readonly createRoot: typeof createRoot}

type RouterModule = ReactModule & {readonly TanStackRouterDevtoolsPanel: typeof TanStackRouterDevtoolsPanel}

type QueryModule = ReactModule & {readonly ReactQueryDevtoolsPanel: typeof ReactQueryDevtoolsPanel}

type Mount = (element: HTMLElement) => void

function readShadowRoot(element: HTMLElement): ShadowRoot | undefined {
  const root = element.getRootNode()
  return root instanceof ShadowRoot ? root : undefined
}

function renderReact(module: ReactModule, element: HTMLElement, view: Accessor<ReactNode>) {
  const root = module.createRoot(element)
  onCleanup(() => root.unmount())
  createKeyed(createMemo(view), (node) => root.render(node), {otherwise: () => root.render(null)})
}

async function loadRouterPane(url: string, router: Accessor<AnyRouter | null>): Promise<Mount> {
  const module: RouterModule = await import(url)
  return (element) =>
    renderReact(module, element, () => {
      const current = router()
      return (
        current &&
        module.createElement(module.TanStackRouterDevtoolsPanel, {
          router: current,
          shadowDOMTarget: readShadowRoot(element),
        })
      )
    })
}

async function loadQueryPane(url: string, client: Accessor<QueryClient | null>, ctx: Context): Promise<Mount> {
  const module: QueryModule = await import(url)
  return (element) =>
    renderReact(module, element, () => {
      const current = client()
      const theme = ctx.appearance.mode()
      return (
        current &&
        module.createElement(module.ReactQueryDevtoolsPanel, {
          client: current,
          theme,
          shadowDOMTarget: readShadowRoot(element),
        })
      )
    })
}

function DevtoolsPane(props: {readonly mount: Mount}): JSX.Element {
  let element: HTMLDivElement | undefined
  onMount(() => element && props.mount(element))
  return <div class="flex-col h-full min-h-0 hidden @lg:flex" ref={(div) => (element = div)} />
}

type DevtoolsSpec = {
  readonly id: 'router' | 'query'
  readonly title: string
  readonly icon: (props: {'aria-hidden': 'true'}) => JSX.Element
  readonly found: Accessor<boolean>
  readonly load: (url: string) => Promise<Mount>
}

function renderDevtools(ui: InternalUi, Pane: () => JSX.Element): JSX.Element {
  return (
    <div class="@container h-full min-h-0">
      <p class="text-chat-sm text-chat-text-3 p-3 @lg:hidden">{NARROW}</p>
      <ErrorBoundary fallback={(error) => <ui.ErrorMessage message={failureMessage(error)} />}>
        <Suspense>
          <Pane />
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}

function addDevtoolsPanel(
  ctx: Context,
  available: Accessor<DevtoolsAvailable>,
  targets: FlightTargets,
  spec: DevtoolsSpec,
) {
  const tab: PanelTab = {
    id: `${spec.id}-devtools`,
    title: spec.title,
    pinned: true,
    label: () => {
      onCleanup(() => targets.set(spec.id, undefined))
      return (
        <span class="inline-flex gap-1 items-center" ref={(element) => targets.set(spec.id, element)}>
          <spec.icon aria-hidden="true" />
          {spec.title}
        </span>
      )
    },
  }
  const Pane = lazy(async () => {
    const path = `${available().base}@id/__x00__virtual:conciv-tanstack-devtools/${spec.id}`
    const mount = await spec.load(new URL(path, location.origin).href)
    return {default: () => <DevtoolsPane mount={mount} />}
  })
  const ui = OpaqueUi.toInternal(ctx.ui)
  const listed = () => available()[spec.id] && spec.found()
  ctx.add(Panel, {
    id: tab.id,
    region: 'pane',
    list: () => (listed() ? [tab] : []),
    render: () => renderDevtools(ui, Pane),
  })
  return listed
}

export function addDevtoolsPanels(
  ctx: Context,
  tree: Accessor<ReactTree | null>,
  targets: FlightTargets,
): Readonly<Record<Tab, Accessor<boolean>>> {
  const queryClient = createMemo(() => {
    const current = tree()
    return current === null ? null : findQueryClient(current)
  })
  const router = createMemo(() => {
    const current = tree()
    return current === null ? null : findRouter(current)
  })
  const answer = useQuery(() => ({
    ...ctx.client.rpc(Definition).devtools.queryOptions({input: undefined}),
    enabled: router() !== null || queryClient() !== null,
    refetchOnWindowFocus: false,
  }))
  const available = () => answer.data ?? NONE
  const routerListed = addDevtoolsPanel(ctx, available, targets, {
    id: 'router',
    title: 'Router',
    icon: RouteIcon,
    found: () => router() !== null,
    load: (url) => loadRouterPane(url, router),
  })
  const queryListed = addDevtoolsPanel(ctx, available, targets, {
    id: 'query',
    title: 'Query',
    icon: DatabaseIcon,
    found: () => queryClient() !== null,
    load: (url) => loadQueryPane(url, queryClient, ctx),
  })
  return {router: routerListed, query: queryListed}
}
