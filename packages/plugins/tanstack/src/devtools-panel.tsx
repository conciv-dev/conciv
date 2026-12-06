import {createMemo, ErrorBoundary, onCleanup, onMount, Show, type Accessor, type JSX} from 'solid-js'
import {Effect, Queue, Stream, SubscriptionRef} from 'effect'
import {z} from 'zod'
import DatabaseIcon from 'lucide-solid/icons/database'
import RouteIcon from 'lucide-solid/icons/route'
import type {CSSProperties, ReactNode} from 'react'
import type {QueryClient} from '@tanstack/react-query'
import type {AnyRouter} from '@tanstack/react-router'
import {createKeyed, Panel, type Context, type PanelTab} from '@conciv/frontend-plugin-api'
import {OpaqueUi, type InternalUi} from '@internal/frontend-app-api'
import type {ReactFiber, ReactTree} from '@conciv/frontend-plugin-api/page'
import {clientFromFiber} from './query-adapter.js'
import {failureMessage, routerFromFiber} from './router-adapter.js'
import type {FlightTargets, Tab} from './devtools-flight-animation.js'
import {
  DEVTOOLS_ASK_EVENT,
  DEVTOOLS_PANEL_EVENT,
  type DevtoolsPanel,
  type QueryPanel,
  type RouterPanel,
} from './devtools-channel.js'
import {follow, runInOwnerScope} from './solid-runtime.js'

type Announced = {readonly router?: RouterPanel; readonly query?: QueryPanel}

type Mount = (element: HTMLElement) => void

const callable = <T,>() => z.custom<T>((value) => typeof value === 'function')

const PanelAnnounce = z.discriminatedUnion('devtool', [
  z.object({
    devtool: z.literal('router'),
    createElement: callable<RouterPanel['createElement']>(),
    createRoot: callable<RouterPanel['createRoot']>(),
    Panel: callable<RouterPanel['Panel']>(),
  }),
  z.object({
    devtool: z.literal('query'),
    createElement: callable<QueryPanel['createElement']>(),
    createRoot: callable<QueryPanel['createRoot']>(),
    Panel: callable<QueryPanel['Panel']>(),
  }),
]) satisfies z.ZodType<DevtoolsPanel>

function listenForPanels(): Stream.Stream<DevtoolsPanel> {
  return Stream.callback<DevtoolsPanel>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const announce = (event: Event) => {
          const detail = PanelAnnounce.safeParse(event instanceof CustomEvent ? event.detail : undefined)
          if (detail.success) Queue.offerUnsafe(queue, detail.data)
        }
        window.addEventListener(DEVTOOLS_PANEL_EVENT, announce)
        window.dispatchEvent(new CustomEvent(DEVTOOLS_ASK_EVENT))
        return () => window.removeEventListener(DEVTOOLS_PANEL_EVENT, announce)
      }),
      (stop) => Effect.sync(stop),
    ),
  )
}

function addPanel(current: Announced, panel: DevtoolsPanel): Announced {
  if (current[panel.devtool]?.Panel === panel.Panel) return current
  return panel.devtool === 'router' ? {...current, router: panel} : {...current, query: panel}
}

function followPanels(): Accessor<Announced> {
  const announced = Effect.runSync(SubscriptionRef.make<Announced>({}))
  runInOwnerScope(
    listenForPanels().pipe(
      Stream.runForEach((panel) => SubscriptionRef.update(announced, (current) => addPanel(current, panel))),
    ),
  )
  return follow(announced)
}

function readShadowRoot(element: HTMLElement): ShadowRoot | undefined {
  const root = element.getRootNode()
  return root instanceof ShadowRoot ? root : undefined
}

function renderReact(module: DevtoolsPanel, element: HTMLElement, view: Accessor<ReactNode>) {
  const root = module.createRoot(element)
  onCleanup(() => root.unmount())
  createKeyed(createMemo(view), (node) => root.render(node), {otherwise: () => root.render(null)})
}

function mountRouterPane(module: RouterPanel, router: Accessor<AnyRouter | null>): Mount {
  return (element) => {
    const style = {height: '100%', '--tsrd-font-size': getComputedStyle(element).fontSize}
    renderReact(module, element, () => {
      const current = router()
      return (
        current &&
        module.createElement(module.Panel, {
          router: current,
          style,
          shadowDOMTarget: readShadowRoot(element),
        })
      )
    })
  }
}

function mountQueryPane(module: QueryPanel, client: Accessor<QueryClient | null>, ctx: Context): Mount {
  return (element) => {
    const style: CSSProperties & {'--tsqd-font-size': string} = {'--tsqd-font-size': getComputedStyle(element).fontSize}
    renderReact(module, element, () => {
      const current = client()
      const theme = ctx.appearance.mode()
      return (
        current &&
        module.createElement(module.Panel, {
          client: current,
          theme,
          style,
          shadowDOMTarget: readShadowRoot(element),
        })
      )
    })
  }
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
  readonly mount: Accessor<Mount | null>
}

function renderDevtools(ui: InternalUi, mount: Accessor<Mount | null>): JSX.Element {
  return (
    <div class="@container h-full min-h-0">
      <ui.Empty
        class="h-full @lg:hidden"
        icon={<ui.Icon name="columns-2" />}
        title="The devtools need more room"
        description="Drag the pane's edge to widen it."
      />
      <ErrorBoundary fallback={(error) => <ui.ErrorMessage message={failureMessage(error)} />}>
        <Show when={mount()} keyed>
          {(current) => <DevtoolsPane mount={current} />}
        </Show>
      </ErrorBoundary>
    </div>
  )
}

function addDevtoolsPanel(ctx: Context, targets: FlightTargets, spec: DevtoolsSpec) {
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
  const ui = OpaqueUi.toInternal(ctx.ui)
  const listed = () => spec.found() && spec.mount() !== null
  ctx.add(Panel, {
    id: tab.id,
    region: 'pane',
    list: () => (listed() ? [tab] : []),
    render: () => renderDevtools(ui, spec.mount),
  })
  return listed
}

function watchFiber<T>(tree: Accessor<ReactTree | null>, match: (fiber: ReactFiber) => T | null): Accessor<T | null> {
  const found = Effect.runSync(SubscriptionRef.make<T | null>(null))
  createKeyed(
    tree,
    (current) =>
      runInOwnerScope(current.watch(match).pipe(Stream.runForEach((value) => SubscriptionRef.set(found, value)))),
    {otherwise: () => Effect.runSync(SubscriptionRef.set(found, null))},
  )
  return follow(found)
}

export function addDevtoolsPanels(
  ctx: Context,
  tree: Accessor<ReactTree | null>,
  targets: FlightTargets,
): Readonly<Record<Tab, Accessor<boolean>>> {
  const queryClient = watchFiber(tree, clientFromFiber)
  const router = watchFiber(tree, routerFromFiber)
  const announced = followPanels()
  const routerPanel = createMemo(() => announced().router)
  const queryPanel = createMemo(() => announced().query)
  const routerMount = createMemo(() => {
    const panel = routerPanel()
    return panel === undefined ? null : mountRouterPane(panel, router)
  })
  const queryMount = createMemo(() => {
    const panel = queryPanel()
    return panel === undefined ? null : mountQueryPane(panel, queryClient, ctx)
  })
  const routerListed = addDevtoolsPanel(ctx, targets, {
    id: 'router',
    title: 'Router',
    icon: RouteIcon,
    found: () => router() !== null,
    mount: routerMount,
  })
  const queryListed = addDevtoolsPanel(ctx, targets, {
    id: 'query',
    title: 'Query',
    icon: DatabaseIcon,
    found: () => queryClient() !== null,
    mount: queryMount,
  })
  return {router: routerListed, query: queryListed}
}
