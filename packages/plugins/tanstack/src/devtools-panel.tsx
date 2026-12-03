import {createMemo, ErrorBoundary, lazy, onCleanup, onMount, Suspense, untrack, type Accessor, type JSX} from 'solid-js'
import {useQuery} from '@conciv/client'
import DatabaseIcon from 'lucide-solid/icons/database'
import RouteIcon from 'lucide-solid/icons/route'
import {Predicate, Stream, SubscriptionRef} from 'effect'
import {z} from 'zod'
import type {AnyRouter} from '@tanstack/react-router'
import {createKeyed, Panel, type Context, type PanelTab} from '@conciv/frontend-plugin-api'
import {OpaqueUi, type InternalUi} from '@internal/frontend-app-api'
import type {ReactTree} from '@conciv/frontend-plugin-api/page'
import {findQueryClient} from './query-adapter.js'
import {isTanstackRouter} from './router-adapter.js'
import type {FlightTargets} from './devtools-detection.js'
import {accessorStream, runInOwnerScope} from './solid-runtime.js'
import {Definition, type DevtoolsAvailable} from './rpc.js'

const NARROW = "The devtools need more room. Drag the pane's edge to widen it."

const NOT_INSTALLED = "The project's devtools package could not be loaded. Reload the page after installing it."

const MODULE_PATH = '/@id/__x00__virtual:conciv-tanstack-devtools/'

const QUERY_ONLINE_OPTION = 'onlineManager'

const NONE: DevtoolsAvailable = {router: false, query: false}

type Core = {mount(element: HTMLElement): void; unmount(): void}

type RouterCore = Core & {setRouterState(state: unknown): void}

type RouterCoreClass = new (options: {
  router: AnyRouter
  routerState: unknown
  shadowDOMTarget: ShadowRoot | undefined
  style: Record<string, string>
}) => RouterCore

type OnlineStatus = {subscribe: (listener: (online: boolean) => void) => () => void; isOnline: () => boolean}

type Scheme = 'light' | 'dark'

type QueryCoreClass = new (options: Readonly<Record<string, unknown>>) => Core & {setTheme(theme: Scheme): void}

const isFunction = (value: unknown) => Predicate.isFunction(value)

const RouterModule = z.object({
  core: z.object({TanStackRouterDevtoolsPanelCore: z.custom<RouterCoreClass>(isFunction)}).nullable(),
})

const QueryModule = z.object({
  core: z.object({TanstackQueryDevtoolsPanel: z.custom<QueryCoreClass>(isFunction)}).nullable(),
  online: z
    .custom<OnlineStatus>(
      (value) => Predicate.isObject(value) && isFunction(value.subscribe) && isFunction(value.isOnline),
    )
    .optional(),
})

const RouterStore = z.custom<{subscribe: (listener: () => void) => {unsubscribe: () => void}}>(
  (value) => Predicate.isObject(value) && isFunction(value.subscribe),
)

type Mount = (element: HTMLElement, shadowDOMTarget: ShadowRoot | undefined) => () => void

function loadModule(devtool: keyof DevtoolsAvailable): Promise<unknown> {
  return import(new URL(`${MODULE_PATH}${devtool}`, location.origin).href)
}

function readRouter(): AnyRouter | null {
  const router: unknown = Reflect.get(window, '__TSR_ROUTER__')
  return isTanstackRouter(router) ? router : null
}

async function loadRouterMount(): Promise<Mount | null> {
  const router = readRouter()
  if (router === null) return null
  const loaded = RouterModule.parse(await loadModule('router'))
  if (loaded.core === null) throw new Error(NOT_INSTALLED)
  const RouterDevtools = loaded.core.TanStackRouterDevtoolsPanelCore
  return (element, shadowDOMTarget) => {
    const core = new RouterDevtools({
      router,
      routerState: router.state,
      shadowDOMTarget,
      style: {height: '100%', '--tsrd-font-size': getComputedStyle(element).fontSize},
    })
    core.mount(element)
    const store = RouterStore.safeParse(Reflect.get(router.stores, '__store'))
    const subscription = store.success ? store.data.subscribe(() => core.setRouterState(router.state)) : null
    return () => {
      subscription?.unsubscribe()
      core.unmount()
    }
  }
}

async function loadQueryMount(tree: ReactTree | null, scheme: Accessor<Scheme>): Promise<Mount | null> {
  const client = tree === null ? null : findQueryClient(tree)
  if (client === null) return null
  const loaded = QueryModule.parse(await loadModule('query'))
  const online = loaded.online
  if (loaded.core === null || online === undefined) throw new Error(NOT_INSTALLED)
  const QueryDevtools = loaded.core.TanstackQueryDevtoolsPanel
  return (element, shadowDOMTarget) => {
    const core = new QueryDevtools({
      client,
      queryFlavor: 'React Query',
      version: '5',
      [QUERY_ONLINE_OPTION]: online,
      buttonPosition: 'bottom-left',
      position: 'bottom',
      initialIsOpen: true,
      errorTypes: [],
      shadowDOMTarget,
      theme: untrack(scheme),
    })
    core.mount(element)
    createKeyed(scheme, (theme) => core.setTheme(theme))
    return () => core.unmount()
  }
}

function readShadowRoot(element: HTMLElement): ShadowRoot | undefined {
  const root = element.getRootNode()
  return root instanceof ShadowRoot ? root : undefined
}

function DevtoolsMount(props: {readonly mount: Mount}): JSX.Element {
  return (
    <div
      class="flex-col h-full min-h-0 hidden @lg:flex"
      ref={(element) => onMount(() => onCleanup(props.mount(element, readShadowRoot(element))))}
    />
  )
}

function readFailure(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function renderDevtools(ui: InternalUi, spec: DevtoolsSpec): JSX.Element {
  const Devtools = lazy(async () => {
    const mount = await spec.load()
    return {
      default: () =>
        mount === null ? (
          <p class="text-chat-sm text-chat-text-3 p-3">{spec.missing}</p>
        ) : (
          <DevtoolsMount mount={mount} />
        ),
    }
  })
  return (
    <div class="@container h-full min-h-0">
      <p class="text-chat-sm text-chat-text-3 p-3 @lg:hidden">{NARROW}</p>
      <ErrorBoundary fallback={(error) => <ui.ErrorMessage message={readFailure(error)} />}>
        <Suspense>
          <Devtools />
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}

type DevtoolsSpec = {
  readonly id: keyof DevtoolsAvailable
  readonly title: string
  readonly icon: (props: {'aria-hidden': 'true'}) => JSX.Element
  readonly missing: string
  readonly found: Accessor<boolean>
  readonly load: () => Promise<Mount | null>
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
  const ui = OpaqueUi.toInternal(ctx.ui)
  const listed = () => available()[spec.id] && spec.found()
  runInOwnerScope(
    accessorStream(listed).pipe(
      Stream.runForEach((has) =>
        SubscriptionRef.update(targets.detected, (detection) => ({
          ...detection,
          tabs: {...detection.tabs, [spec.id]: has},
        })),
      ),
    ),
  )
  ctx.add(Panel, {
    id: tab.id,
    region: 'pane',
    list: () => (listed() ? [tab] : []),
    render: () => renderDevtools(ui, spec),
  })
}

export function addDevtoolsPanels(ctx: Context, tree: Accessor<ReactTree | null>, targets: FlightTargets) {
  const queryClient = createMemo(() => {
    const current = tree()
    return current === null ? null : findQueryClient(current)
  })
  const router = createMemo(() => {
    tree()?.rootFibers()
    return readRouter()
  })
  const answer = useQuery(() => ({
    ...ctx.client.rpc(Definition).devtools.queryOptions({input: undefined}),
    enabled: router() !== null || queryClient() !== null,
    refetchOnWindowFocus: false,
  }))
  const available = () => answer.data ?? NONE
  addDevtoolsPanel(ctx, available, targets, {
    id: 'router',
    title: 'Router',
    icon: RouteIcon,
    missing: 'No router on this page.',
    found: () => router() !== null,
    load: loadRouterMount,
  })
  addDevtoolsPanel(ctx, available, targets, {
    id: 'query',
    title: 'Query',
    icon: DatabaseIcon,
    missing: 'No query client on this page.',
    found: () => queryClient() !== null,
    load: () => loadQueryMount(tree(), () => ctx.appearance.mode()),
  })
}
