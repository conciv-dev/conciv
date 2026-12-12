import {
  RouterProvider,
  createBrowserHistory,
  createRouter,
  useRouter,
  type ErrorComponentProps,
  type RouterHistory,
} from '@tanstack/solid-router'
import {makeEventListener} from '@solid-primitives/event-listener'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {once, uniq} from 'es-toolkit'
import {z} from 'zod'
import type {Log} from 'evlog'
import type {IconName} from '@conciv/frontend-plugin-api'
import {normalizeApiBase, type EngineConnection, type EngineTrust, type TrustListener} from '@conciv/client'
import {MIN_DELAY} from '@conciv/types/min-delay'
import {ENGINE_EVENT, WidgetEngineDetail} from '@conciv/types/event-bus'
import {widgetErrors} from '@conciv/errors'
import {createStoredHistory, SYSTEM_MOVE, type StoredHistory} from '@internal/storage-history'
import {
  Show,
  createMemo,
  createRenderEffect,
  createResource,
  on,
  onCleanup,
  onMount,
  untrack,
  type Accessor,
  type JSX,
} from 'solid-js'
import {routeTree} from './routeTree.gen'
import {quickSearchSchema} from './lib/quick-search-schemas.js'
import {styleRoot} from './lib/shadow.js'
import {PendingPane} from './shell/pending.js'
import {becameTrusted, engineLock, engineLoginQueryOptions} from './app/engine-login.js'
import type {Platform} from './app/platform.js'
import {onCleanupLogged, useConciv, type ConcivContextValue} from './app/context.js'
import {persistWidgetHistory, type WidgetHistoryKey} from './runtime/persistence/widget-history.js'
import {ErrorScreen} from './shell/error-screen.js'
import {loginSearchSchema} from './lib/login-search-schemas.js'
import {classifyRpcError, rpcErrorCode, type RpcErrorClassification} from './shell/rpc-error-message.js'

const ENGINE_UNREACHABLE_MESSAGE = "conciv couldn't reach the engine. Check that the dev server is still running."
const GENERIC_ERROR_MESSAGE = 'Something went wrong. Try again.'

function defaultErrorComponent(props: ErrorComponentProps): JSX.Element {
  const router = useRouter()
  const {connection, login} = useConciv()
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

export type ConcivRouterContext = Pick<
  ConcivContextValue,
  'queryClient' | 'data' | 'login' | 'apiBase' | 'settings' | 'pluginPanels'
>

type TrustHandlers = {rerunRefused: () => void; trusted: () => void; revoked: () => void}

function watchTrust(trust: EngineTrust | undefined, handlers: TrustHandlers): void {
  if (trust === undefined) return
  untrack(() => {
    if (trust.isTrusted()) handlers.trusted()
    if (engineLock(trust.status()) === 'revoked') handlers.revoked()
  })
  onCleanup(
    trust.subscribe((status, previous) => {
      if (engineLock(status) === 'revoked') handlers.revoked()
      if (!becameTrusted(status, previous)) return
      handlers.rerunRefused()
      handlers.trusted()
    }),
  )
}

type Navigation = {
  readonly history: RouterHistory
  readonly stored: StoredHistory | undefined
  readonly settled: Promise<void>
}

function navigationHistory(navigation: Platform['navigation']): Navigation {
  if (navigation === 'browser') return {history: createBrowserHistory(), stored: undefined, settled: Promise.resolve()}
  if ('history' in navigation) return {history: navigation.history, stored: undefined, settled: Promise.resolve()}
  const stored = createStoredHistory()
  return {history: stored.history, stored, settled: stored.settled}
}

function widgetHistoryKey(platform: Platform): WidgetHistoryKey | undefined {
  const navigation = platform.navigation
  if (navigation === 'browser' || 'history' in navigation) return undefined
  if (navigation.widget === undefined || !navigation.persist || platform.browserTab === undefined) return undefined
  return {widget: navigation.widget, tab: platform.browserTab}
}

function followWidgetHistory(
  stored: StoredHistory | undefined,
  connection: Accessor<EngineConnection | undefined>,
  key: WidgetHistoryKey | undefined,
): () => void {
  if (stored === undefined) return () => {}
  const bound = {close: () => {}}
  createRenderEffect(
    on(connection, (current) => {
      if (current === undefined) return
      bound.close = persistWidgetHistory(stored, current, key)
      onCleanup(bound.close)
    }),
  )
  return () => bound.close()
}

function createConcivRouter(history: RouterHistory, context: ConcivRouterContext) {
  return createRouter({
    routeTree,
    history,
    scrollRestoration: () => false,
    defaultPendingComponent: PendingPane,
    defaultPendingMs: MIN_DELAY.ms,
    defaultPendingMinMs: MIN_DELAY.minMs,
    defaultErrorComponent,
    context,
  })
}

function readRebindApiBase(apiBase: string, log: Log): string | undefined {
  try {
    return normalizeApiBase(apiBase)
  } catch (error) {
    log.error({message: 'the rebind names no engine base', action: 'rebind', apiBase, error})
    return undefined
  }
}

export function Shell(): JSX.Element {
  const conciv = useConciv()
  const {platform, queryClient, data, login, apiBase} = conciv
  const log = useLog()
  styleRoot(platform.root)
  const navigation = navigationHistory(platform.navigation)
  onCleanupLogged(() => navigation.stored?.history.destroy())
  const settled = conciv.servers ? Promise.resolve() : navigation.settled
  const leaveHistory = conciv.servers
    ? () => {}
    : followWidgetHistory(navigation.stored, conciv.connection, widgetHistoryKey(platform))
  const router = createConcivRouter(navigation.history, {
    queryClient,
    data,
    login,
    apiBase,
    settings: conciv.settings,
    pluginPanels: conciv.pluginPanels,
  })
  const openRefusedLinkLogin = (): Promise<void> => {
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
  if (login !== undefined)
    void queryClient
      .fetchQuery(engineLoginQueryOptions(apiBase(), login))
      .then((outcome) => (outcome === 'linkRefused' ? openRefusedLinkLogin() : undefined))
      .catch((error: unknown) => log.error({message: 'the boot login failed', action: 'login', error}))
  const shownSessions = (): string[] =>
    uniq(
      router.matchRoutes(router.parseLocation(router.history.location)).flatMap((match) => {
        const shown = match.routeId === '/quick' ? quickSearchSchema.parse(match.search).panes : []
        const opened = PaneParamsSchema.safeParse(match.params).data?.sessionId
        return opened === undefined ? shown : [opened, ...shown]
      }),
    )
  const handlers: TrustHandlers = {
    rerunRefused: () => {
      void queryClient.invalidateQueries({predicate: (query) => query.state.status === 'error'})
      void router.invalidate()
    },
    trusted: once(() => {
      void settled.then(() => data.forgetGoneDrafts(shownSessions()))
    }),
    revoked: () => {
      void data.forgetLocalDrafts()
    },
  }
  createRenderEffect(() => watchTrust(conciv.trust(), handlers))
  async function rebind(asked: string): Promise<void> {
    if (login === undefined) throw widgetErrors.NO_ENGINE_TO_REBIND()
    if (asked === '') return
    const nextApiBase = readRebindApiBase(asked, log)
    if (nextApiBase === undefined || nextApiBase === apiBase()) return
    if (platform.connect === undefined) throw widgetErrors.CANNOT_BIND()
    const search = router.latestLocation.search
    leaveHistory()
    navigation.stored?.reset()
    await router.navigate({to: '/panel', search, replace: true, state: SYSTEM_MOVE}).catch((error: unknown) => {
      log.error({message: 'the widget did not leave this engine’s session before a rebind', action: 'rebind', error})
    })
    platform.connect(nextApiBase, undefined)
    queryClient.resetQueries().catch((error: unknown) => {
      log.error({message: 'the queries did not reset after a rebind', action: 'rebind', error})
    })
    const trusted = login.requestTrust().catch((error: unknown) => {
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
  makeEventListener(platform.host, ENGINE_EVENT, (event) => {
    const asked = WidgetEngineDetail.safeParse(event instanceof CustomEvent ? event.detail : undefined)
    if (!asked.success) return
    rebind(asked.data.apiBase).catch((error: unknown) => {
      log.error({message: 'the widget did not rebind', action: 'rebind', error})
    })
  })
  const unmounted = new AbortController()
  onCleanup(() => unmounted.abort())
  const [known] = createResource(() =>
    settled.then(() => {
      if (unmounted.signal.aborted) return
      router.load().catch((error: unknown) => {
        log.error({message: 'the router did not load the widget’s first location', action: 'widget', error})
      })
    }),
  )
  return (
    <Show when={known.state === 'ready'}>
      <RouterProvider router={router} />
    </Show>
  )
}

declare module '@tanstack/solid-router' {
  interface Register {
    router: ReturnType<typeof createConcivRouter>
  }
  interface HistoryState {
    sessionMenuOpened?: true
  }
  interface StaticDataRouteOption {
    settingsTab?: {label: string; icon: IconName; order: number; pinned?: true}
  }
}
