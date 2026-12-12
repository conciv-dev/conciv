import {
  RouterProvider,
  createBrowserHistory,
  createMemoryHistory,
  createRouter,
  useRouter,
  type ErrorComponentProps,
  type RouterHistory,
} from '@tanstack/solid-router'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {once, uniq} from 'es-toolkit'
import {z} from 'zod'
import type {Log} from 'evlog'
import type {IconName} from '@conciv/frontend-plugin-api'
import type {EngineDefinition} from '@conciv/protocol/widget'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import {normalizeApiBase} from '@conciv/client'
import {MIN_DELAY} from '@conciv/types/min-delay'
import {widgetErrors} from '@conciv/errors'
import {createStoredHistory, SYSTEM_MOVE, type StoredHistory} from '@internal/storage-history'
import {Show, createMemo, from, onCleanup, onMount, untrack, type Accessor, type Component, type JSX} from 'solid-js'
import type {EngineConnection, EngineTrust, QueryClient, TrustListener} from '@conciv/client'
import {routeTree} from './routeTree.gen'
import {quickSearchSchema} from './lib/quick-search-schemas.js'
import type {AppData} from './data/app-data.js'
import type {ConcivSettings} from './data/settings.js'
import {PendingPane} from './shell/pending.js'
import {becameTrusted, engineLock, type EngineLogin} from './app/engine-login.js'
import {useAppData, useAppQueryClient, useBrowserTab, useEngine, useSettings} from './app/context.js'
import type {ClaimedTab} from './runtime/browser-tab/tab-claim-machine.js'
import type {BuiltinPlugins} from './runtime/plugin/builtins.js'
import {persistWidgetHistory} from './runtime/persistence/widget-history.js'
import {ErrorScreen} from './shell/error-screen.js'
import {loginSearchSchema} from './lib/login-search-schemas.js'
import {classifyRpcError, rpcErrorCode, type RpcErrorClassification} from './shell/rpc-error-message.js'

const ENGINE_UNREACHABLE_MESSAGE = "conciv couldn't reach the engine. Check that the dev server is still running."
const GENERIC_ERROR_MESSAGE = 'Something went wrong. Try again.'

export function defaultErrorComponent(props: ErrorComponentProps): JSX.Element {
  const router = useRouter()
  const {connection, login} = useEngine()
  const classification = createMemo<RpcErrorClassification>(() =>
    classifyRpcError(props.error, ENGINE_UNREACHABLE_MESSAGE, GENERIC_ERROR_MESSAGE),
  )
  const retry = async (): Promise<void> => {
    if (classification().transportFailure) connection()?.reset()
    await login?.requestTrust()
    await router.invalidate()
  }
  const onTrustChange: TrustListener = (status, previous) => {
    if (becameTrusted(status, previous)) void retry()
  }
  const onReachable = (reachable: boolean): void => {
    if (reachable) void retry()
  }
  onMount(() => {
    const engine = connection()
    if (engine === undefined) return
    if (classification().transportFailure) onCleanup(engine.subscribeReachability(onReachable))
    if (engine.trust.isTrusted() && rpcErrorCode(props.error) === 'UNAUTHORIZED') void retry()
    onCleanup(engine.trust.subscribe(onTrustChange))
  })
  return <ErrorScreen message={classification().message} detail={classification().fix} onRetry={() => void retry()} />
}

const PaneParamsSchema = z.object({sessionId: z.string()})

export type PanelKeyStatus = 'listed' | 'unlisted' | 'pending'

type PanelKeyLookup = (input: {readonly sessionId: string; readonly key: string}) => PanelKeyStatus

export type ConcivRouterContext = {
  settings: ConcivSettings
  queryClient: QueryClient
  data: AppData
  apiBase: () => string
  connection: () => EngineConnection | undefined
  login?: EngineLogin
  builtins: BuiltinPlugins
  pluginPanels: {
    bind: (lookup: PanelKeyLookup) => () => void
    status: PanelKeyLookup
  }
}

export type WidgetNavigation =
  | 'browser'
  | {readonly history: RouterHistory}
  | {readonly widget: WidgetId | undefined; readonly tab?: ClaimedTab | 'claim'}

type TrustHandlers = {rerunRefused: () => void; trusted: () => void; revoked: () => void}

type Navigation = {readonly history: RouterHistory; readonly stored?: StoredHistory}

function followTrust(trust: Accessor<EngineTrust | undefined>, handlers: TrustHandlers): Accessor<void> {
  return createMemo(() => {
    const current = trust()
    if (current === undefined) return
    untrack(() => {
      if (current.isTrusted()) handlers.trusted()
      if (engineLock(current.status()) === 'revoked') handlers.revoked()
    })
    onCleanup(
      current.subscribe((status, previous) => {
        if (engineLock(status) === 'revoked') handlers.revoked()
        if (!becameTrusted(status, previous)) return
        handlers.rerunRefused()
        handlers.trusted()
      }),
    )
  })
}

function createPluginPanels(): ConcivRouterContext['pluginPanels'] {
  const bound: {lookup?: PanelKeyLookup} = {}
  return {
    bind(lookup) {
      bound.lookup = lookup
      return () => {
        if (bound.lookup === lookup) bound.lookup = undefined
      }
    },
    status: (input) => bound.lookup?.(input) ?? 'pending',
  }
}

function openHistory(navigation: WidgetNavigation, servers: boolean, settings: ConcivSettings): Navigation {
  if (navigation === 'browser') return {history: createBrowserHistory()}
  if ('history' in navigation) return {history: navigation.history}
  if (servers)
    return {
      history: createMemoryHistory({
        initialEntries: [settings.defaultOpen ? '/panel/connect?open=true' : '/panel/connect'],
      }),
    }
  const stored = createStoredHistory()
  onCleanup(() => stored.history.destroy())
  return {history: stored.history, stored}
}

function followWidgetHistory(navigation: WidgetNavigation, stored: StoredHistory): () => void {
  const engine = useEngine()
  const tab = useBrowserTab()
  const widget = navigation !== 'browser' && 'widget' in navigation ? navigation.widget : undefined
  const key = widget === undefined || tab === undefined || !tab.persist ? undefined : {widget, tab: tab.tab}
  const persisting = createMemo(() => {
    const connection = engine.connection()
    if (connection === undefined) return () => undefined
    const close = persistWidgetHistory(stored, connection, key)
    onCleanup(close)
    return close
  })
  return () => persisting()()
}

function readRebindApiBase(apiBase: string, log: Log): string | undefined {
  try {
    return normalizeApiBase(apiBase)
  } catch (error) {
    log.error({message: 'the rebind names no engine base', action: 'rebind', apiBase, error})
    return undefined
  }
}

function createConcivRouter(
  history: RouterHistory,
  context: ConcivRouterContext,
  innerWrap: Component<{children: JSX.Element}>,
) {
  const hostRouter = window.__TSR_ROUTER__
  const router = createRouter({
    routeTree,
    history,
    scrollRestoration: () => false,
    defaultPendingComponent: PendingPane,
    defaultPendingMs: MIN_DELAY.ms,
    defaultPendingMinMs: MIN_DELAY.minMs,
    defaultErrorComponent,
    InnerWrap: innerWrap,
    context,
  })
  window.__TSR_ROUTER__ = hostRouter
  return router
}

type ConcivRouter = ReturnType<typeof createConcivRouter>

function shownSessions(router: ConcivRouter): string[] {
  return uniq(
    router.matchRoutes(router.parseLocation(router.history.location)).flatMap((match) => {
      const shown = match.routeId === '/quick' ? quickSearchSchema.parse(match.search).panes : []
      const opened = PaneParamsSchema.safeParse(match.params).data?.sessionId
      return opened === undefined ? shown : [opened, ...shown]
    }),
  )
}

function openRefusedLinkLogin(router: ConcivRouter): Promise<void> {
  const location = router.latestLocation
  const leaf = router.matchRoutes(location).at(-1)
  const atLogin = leaf?.routeId === '/login'
  const redirect = atLogin ? loginSearchSchema.parse(leaf.search).redirect : location.href
  return router.navigate({
    to: '/login',
    search: {redirect: leaf?.routeId === '/' ? undefined : redirect, notice: 'linkRefused'},
    replace: atLogin,
  })
}

export function WidgetRouter(props: {
  navigation: WidgetNavigation
  builtins: BuiltinPlugins
  innerWrap: Component<{children: JSX.Element}>
  expose: (engine: EngineDefinition) => void
}): JSX.Element {
  const log = useLog()
  const engine = useEngine()
  const queryClient = useAppQueryClient()
  const data = useAppData()
  const settings = useSettings()
  const navigation = untrack(() => props.navigation)
  const opened = openHistory(navigation, engine.servers, settings)
  const stored = opened.stored
  const leaveHistory = stored === undefined ? () => undefined : followWidgetHistory(navigation, stored)
  const settled = from<boolean>((set) => {
    void (stored?.settled ?? Promise.resolve()).then(() => set(true))
    return () => undefined
  }, false)
  const routerReady = Promise.withResolvers<ConcivRouter>()
  const held: {router?: ConcivRouter} = {}
  followTrust(engine.trust, {
    rerunRefused: () => {
      void queryClient.invalidateQueries({predicate: (query) => query.state.status === 'error'})
      void held.router?.invalidate()
    },
    trusted: once(() => {
      void routerReady.promise.then((router) => data.forgetGoneDrafts(shownSessions(router)))
    }),
    revoked: () => {
      void data.forgetLocalDrafts()
    },
  })
  void engine.booted
    .then((outcome) => (outcome === 'linkRefused' ? routerReady.promise.then(openRefusedLinkLogin) : undefined))
    .catch((error: unknown) => log.error({message: 'the boot login failed', action: 'login', error}))
  async function rebind(asked: string): Promise<void> {
    if (engine.servers) throw widgetErrors.NO_ENGINE_TO_REBIND()
    if (asked === '') return
    const nextApiBase = readRebindApiBase(asked, log)
    if (nextApiBase === undefined || nextApiBase === engine.apiBase()) return
    if (engine.connect === undefined) throw widgetErrors.CANNOT_BIND()
    const router = await routerReady.promise
    const search = router.latestLocation.search
    leaveHistory()
    stored?.reset()
    await router.navigate({to: '/panel', search, replace: true, state: SYSTEM_MOVE}).catch((error: unknown) => {
      log.error({message: 'the widget did not leave this engine’s session before a rebind', action: 'rebind', error})
    })
    engine.connect(nextApiBase, undefined)
    queryClient.resetQueries().catch((error: unknown) => {
      log.error({message: 'the queries did not reset after a rebind', action: 'rebind', error})
    })
    const trusted = engine.login?.requestTrust().catch((error: unknown) => {
      log.error({message: 'the trust check after a rebind failed', action: 'rebind', error})
    })
    const followed = router
      .navigate({
        to: '/',
        search: search.core === undefined ? search : {...search, core: nextApiBase},
        replace: true,
        state: SYSTEM_MOVE,
      })
      .catch((error: unknown) => {
        log.error({
          message: 'the widget did not leave the other engine’s session after a rebind',
          action: 'rebind',
          error,
        })
      })
    await Promise.all([trusted, followed])
  }
  untrack(() => props.expose)({rebind: ({apiBase}) => rebind(apiBase)})
  const context: ConcivRouterContext = {
    settings,
    queryClient,
    data,
    apiBase: engine.apiBase,
    connection: engine.connection,
    login: engine.login,
    builtins: untrack(() => props.builtins),
    pluginPanels: createPluginPanels(),
  }
  const innerWrap = untrack(() => props.innerWrap)
  return (
    <Show when={settled()}>
      {(_settled) => {
        held.router = createConcivRouter(opened.history, context, innerWrap)
        routerReady.resolve(held.router)
        return <RouterProvider router={held.router} />
      }}
    </Show>
  )
}

declare module '@tanstack/solid-router' {
  interface Register {
    router: ConcivRouter
  }
  interface HistoryState {
    sessionMenuOpened?: true
  }
  interface StaticDataRouteOption {
    settingsTab?: {label: string; icon: IconName; order: number; pinned?: true}
  }
}
