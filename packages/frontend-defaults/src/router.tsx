import {createRouter, useRouteContext, useRouter, type ErrorComponentProps} from '@tanstack/solid-router'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {createLocalPersistence, type LocalPersistence} from '@internal/frontend-app-api/persistence/storage'
import {once, uniq} from 'es-toolkit'
import {z} from 'zod'
import type {RouterHistory} from '@tanstack/solid-router'
import type {IconName} from '@conciv/frontend-plugin-api'
import {QueryClient, QueryClientProvider, setupEngineReachability} from '@conciv/client'
import {MIN_DELAY} from '@conciv/types/min-delay'
import type {LinkCode} from '@conciv/protocol/magic-link'
import {createRoot, getOwner, onCleanup, runWithOwner, untrack, type JSX, createMemo, onMount} from 'solid-js'
import type {EngineConnection, EngineTrust, EngineClient, TrustListener} from '@conciv/client'
import {routeTree} from './routeTree.gen'
import {quickSearchSchema} from './lib/quick-search-schemas.js'
import {makeAppData, type AppData} from './data/app-data.js'
import type {ConcivSettings} from './data/settings.js'
import {PendingPane} from './shell/pending.js'
import {
  becameTrusted,
  engineLock,
  engineLocked,
  engineLoginQueryOptions,
  exchangeLinkCode,
  type EngineLogin,
} from './app/engine-login.js'
import type {ConcivTimings, Platform} from './app/platform.js'
import type {ComposedPlugin} from './runtime/plugin/root.js'
import {withShellBuiltins, type BuiltinPlugins} from './runtime/plugin/builtins.js'
import {ErrorScreen} from './shell/error-screen.js'
import {loginSearchSchema} from './lib/login-search-schemas.js'
import {classifyRpcError, rpcErrorCode, type RpcErrorClassification} from './shell/rpc-error-message.js'

const ENGINE_UNREACHABLE_MESSAGE = "conciv couldn't reach the engine. Check that the dev server is still running."
const GENERIC_ERROR_MESSAGE = 'Something went wrong. Try again.'

function defaultErrorComponent(props: ErrorComponentProps): JSX.Element {
  const router = useRouter()
  const connection = useRouteContext({strict: false, select: (context) => context.connection})
  const login = useRouteContext({strict: false, select: (context) => context.login})
  const classification = createMemo<RpcErrorClassification>(() =>
    classifyRpcError(props.error, ENGINE_UNREACHABLE_MESSAGE, GENERIC_ERROR_MESSAGE),
  )
  const retry = async (): Promise<void> => {
    if (classification().transportFailure) connection()?.()?.reset()
    await login()?.requestTrust()
    await router.invalidate()
  }
  const onTrustChange: TrustListener = (status, previous) => {
    if (becameTrusted(status, previous)) void retry()
  }
  const onReachable = (reachable: boolean): void => {
    if (reachable) void retry()
  }
  onMount(() => {
    const engine = connection()?.()
    if (engine === undefined) return
    if (classification().transportFailure) onCleanup(engine.subscribeReachability(onReachable))
    if (engine.trust.isTrusted() && rpcErrorCode(props.error) === 'UNAUTHORIZED') void retry()
    onCleanup(engine.trust.subscribe(onTrustChange))
  })
  return <ErrorScreen message={classification().message} detail={classification().fix} onRetry={() => void retry()} />
}

const PaneParamsSchema = z.object({sessionId: z.string()})

export type ConcivEnvironment = {rootNode: ShadowRoot | Document; document: Document}

export type PanelKeyStatus = 'listed' | 'unlisted' | 'pending'

type PanelKeyLookup = (input: {readonly sessionId: string; readonly key: string}) => PanelKeyStatus

export type ConcivRouterContext = {
  rpc: EngineClient
  environment: ConcivEnvironment
  settings: ConcivSettings
  queryClient: QueryClient
  data: AppData
  connected: () => boolean
  plugins: readonly ComposedPlugin[]
  builtins: BuiltinPlugins
  servers: boolean
  bindApiBase?: (apiBase: string, token: string | undefined) => void
  rebind: (apiBase: string) => Promise<void>
  signIn: (link: LinkCode) => Promise<void>
  platform: Platform
  apiBase: () => string
  connection: () => EngineConnection | undefined
  connectionGeneration: () => number
  bindActiveSession?: (read: () => string | null) => void
  timings: ConcivTimings
  dispose: () => void
  login?: EngineLogin
  pluginPanels: {
    bind: (lookup: PanelKeyLookup) => () => void
    status: PanelKeyLookup
  }
  localPersistence: LocalPersistence
}

export type ConcivRouterConfig = {
  rpc: EngineClient
  history: RouterHistory
  historySettled: Promise<void>
  environment: ConcivEnvironment
  settings: ConcivSettings
  connected?: () => boolean
  plugins?: readonly ComposedPlugin[]
  builtins?: BuiltinPlugins
  servers?: boolean
  bindApiBase?: (apiBase: string, token: string | undefined) => void
  rebind: (apiBase: string) => Promise<void>
  platform: Platform
  apiBase: () => string
  connection: () => EngineConnection | undefined
  connectionGeneration?: () => number
  bindActiveSession?: (read: () => string | null) => void
  login?: EngineLogin
}

type TrustHandlers = {rerunRefused: () => void; trusted: () => void; revoked: () => void}

type EngineWiring = {dispose: () => void; locked: () => boolean; watch: (handlers: TrustHandlers) => void}

function holdEngine(connection: EngineConnection | undefined): EngineTrust | undefined {
  if (connection === undefined) return undefined
  onCleanup(setupEngineReachability(connection))
  return connection.trust
}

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

function wireEngine(connection: () => EngineConnection | undefined): EngineWiring {
  return createRoot((dispose) => {
    const owner = getOwner()
    const trust = createMemo(() => holdEngine(connection()))
    return {
      dispose,
      locked: () => {
        const current = untrack(trust)
        return current !== undefined && engineLocked(current.status())
      },
      watch: (handlers) => runWithOwner(owner, () => createMemo(() => watchTrust(trust(), handlers))),
    }
  })
}

export function createConcivRouter(config: ConcivRouterConfig) {
  const log = useLog()
  const timings = config.platform.timings ?? {}
  const retryDelay = timings.queryRetryDelayMs
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {staleTime: Infinity, refetchOnWindowFocus: 'always', ...(retryDelay === undefined ? {} : {retryDelay})},
    },
  })
  const apiBase = config.apiBase
  const engine = wireEngine(config.connection)
  const lockedOut = (): boolean => engine.locked()
  const data = makeAppData(
    config.rpc,
    queryClient,
    config.platform.draftStore?.(() => !lockedOut()) ?? null,
    lockedOut,
    apiBase,
  )
  const connected = config.connected ?? (() => true)
  const dispose = once(() => {
    engine.dispose()
    data.dispose()
  })
  function ConcivRouterWrap(props: {children: JSX.Element}): JSX.Element {
    onCleanup(dispose)
    return <QueryClientProvider client={queryClient}>{props.children}</QueryClientProvider>
  }
  const router = createRouter({
    routeTree,
    history: config.history,
    scrollRestoration: () => false,
    defaultPendingComponent: PendingPane,
    defaultPendingMs: MIN_DELAY.ms,
    defaultPendingMinMs: MIN_DELAY.minMs,
    defaultErrorComponent,
    Wrap: ConcivRouterWrap,
    context: {
      rpc: config.rpc,
      environment: config.environment,
      settings: config.settings,
      queryClient,
      data,
      connected,
      plugins: config.plugins ?? [],
      builtins: config.builtins ?? withShellBuiltins(undefined),
      servers: config.servers ?? false,
      bindApiBase: config.bindApiBase,
      rebind: config.rebind,
      signIn,
      platform: config.platform,
      apiBase,
      connection: config.connection,
      connectionGeneration: config.connectionGeneration ?? (() => 0),
      bindActiveSession: config.bindActiveSession,
      timings,
      dispose,
      login: config.login,
      pluginPanels: createPluginPanels(),
      localPersistence: createLocalPersistence(),
    },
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
  async function signIn(link: LinkCode): Promise<void> {
    if (config.login === undefined) return
    if ((await exchangeLinkCode(config.login, link)) === 'refused') await openRefusedLinkLogin()
  }
  if (config.login !== undefined)
    void queryClient
      .fetchQuery(engineLoginQueryOptions(apiBase(), config.login))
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
  engine.watch({
    rerunRefused: () => {
      void queryClient.invalidateQueries({predicate: (query) => query.state.status === 'error'})
      void router.invalidate()
    },
    trusted: once(() => {
      void config.historySettled.then(() => data.forgetGoneDrafts(shownSessions()))
    }),
    revoked: () => {
      void data.forgetLocalDrafts()
    },
  })
  return router
}

export function disposeConcivRouter(router: ReturnType<typeof createConcivRouter>): void {
  router.options.context.dispose()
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
