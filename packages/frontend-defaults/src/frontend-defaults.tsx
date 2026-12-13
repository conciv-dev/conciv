import {
  Show,
  createMemo,
  createResource,
  createRoot,
  getOwner,
  on,
  onCleanup,
  untrack,
  type Accessor,
  type JSX,
} from 'solid-js'
import {RouterProvider, createBrowserHistory, type RouterHistory} from '@tanstack/solid-router'
import {
  createStoredHistory,
  engineHistoryAdapter,
  memoryHistoryAdapter,
  type HistoryTrust,
} from '@internal/storage-history'
import {
  makeEngineRpcClient,
  trustedAgain,
  type EngineConnection,
  type EngineClient,
  type TrustStatus,
} from '@conciv/client'
import {createConcivRouter, disposeConcivRouter, type ConcivRouterConfig} from './router.js'
import {parseConcivSettings, type ConcivSettings} from './data/settings.js'
import {styleRoot} from './lib/shadow.js'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import {startWidgetLog, type WidgetLog} from '@internal/log/client'
import {createEngineLogin, engineConnected} from './app/engine-login.js'
import {reserveComposedPlugins, type ComposedPlugin} from './runtime/plugin/root.js'
import {withShellBuiltins, type BuiltinPlugins} from './runtime/plugin/builtins.js'
import type {EngineBinding, Platform} from './app/platform.js'
import {readLogRedact} from '@conciv/types/config-types'
import {widgetErrors} from '@conciv/errors'
import {useLog, WidgetLogContext} from '@conciv/frontend-plugin-api/host'
import {BrowserTabProvider, useBrowserTab} from './runtime/browser-tab/browser-tab-provider.js'
import type {Log} from 'evlog'

export {createDraftStore, openBrowserDraftStore, type DraftStore} from './runtime/persistence/drafts.js'
export {WIDGET_LAYER} from './lib/widget-layer.js'
export {createBrowserEngine, type BrowserEngine} from './app/browser-engine.js'
export type {BuiltinPlugins, DeclaredToolGroup} from './runtime/plugin/builtins.js'
export type {ComposedPlugin} from './runtime/plugin/root.js'
export type {EngineBinding, Platform, PlatformEngine} from './app/platform.js'

type ConcivRouter = ReturnType<typeof createConcivRouter>

type AppParts = {
  platform: Platform
  settings: ConcivSettings
  plugins: readonly ComposedPlugin[]
  builtins: BuiltinPlugins
}

type EngineRpc = {
  client: EngineClient
  session: {read: () => string | null}
  engine: Accessor<EngineBinding | undefined>
}

function runDisposers(disposers: ReadonlyArray<() => void>, log: Log): void {
  for (const dispose of disposers) {
    try {
      dispose()
    } catch (error) {
      log.error({message: 'teardown step failed', action: 'widget', error})
    }
  }
}

type Navigation = {
  readonly history: RouterHistory
  readonly settled: Promise<void>
  readonly teardown: ReadonlyArray<() => void>
}

const HISTORY_WRITE_DEADLINE_MS = 3000

function historyTrust(status: TrustStatus): HistoryTrust {
  return status === 'trusted' || status === 'checking' ? status : 'untrusted'
}

function watchHistoryTrust(trust: EngineConnection['trust']) {
  return (listener: (trust: HistoryTrust) => void): (() => void) => {
    listener(historyTrust(trust.status()))
    return trust.subscribe((status) => listener(historyTrust(status)))
  }
}

function navigationHistory(platform: Platform, connection: EngineConnection | undefined, log: Log): Navigation {
  const navigation = platform.navigation
  if (navigation === 'browser') return {history: createBrowserHistory(), settled: Promise.resolve(), teardown: []}
  if ('history' in navigation) return {history: navigation.history, settled: Promise.resolve(), teardown: []}
  const {widget} = navigation
  const {tab, persist} = useBrowserTab()
  const adapter =
    widget !== undefined && persist && connection !== undefined
      ? engineHistoryAdapter({
          rpc: makeEngineRpcClient(() => connection).history,
          key: {widget, tab},
          trust: watchHistoryTrust(connection.trust),
        })
      : memoryHistoryAdapter()
  const stored = createStoredHistory({adapter, log, writeDeadlineMs: HISTORY_WRITE_DEADLINE_MS})
  return {history: stored.history, settled: stored.ready, teardown: [() => stored.history.destroy()]}
}

function routerConfig(
  parts: AppParts,
  rpc: EngineClient,
  navigation: Pick<Navigation, 'history' | 'settled'>,
  session: {read: () => string | null},
) {
  return {
    rpc,
    history: navigation.history,
    historySettled: navigation.settled,
    environment: {rootNode: parts.platform.root, document},
    settings: parts.settings,
    plugins: parts.plugins,
    builtins: parts.builtins,
    platform: parts.platform,
    bindActiveSession: (read: () => string | null) => {
      session.read = read
    },
  } satisfies Partial<ConcivRouterConfig>
}

function loadKnownLocation(
  router: ConcivRouter,
  navigation: Pick<Navigation, 'settled'>,
  unmounted: AbortSignal,
): Promise<void> {
  return navigation.settled.then(() => {
    if (unmounted.aborted) return
    router.load().catch((error: unknown) => {
      router.options.context.data.log.error({
        message: 'the router did not load the widget’s first location',
        action: 'widget',
        error,
      })
    })
  })
}

function renderRouter(router: ConcivRouter, navigation: Navigation): JSX.Element {
  const tree = createRoot((disposeTree) => {
    const unmounted = new AbortController()
    onCleanup(() => unmounted.abort())
    const [known] = createResource(() => loadKnownLocation(router, navigation, unmounted.signal))
    return {
      disposeTree,
      view: (
        <Show when={known.state === 'ready'}>
          <RouterProvider router={router} />
        </Show>
      ),
    }
  }, getOwner())
  const teardown = [
    ...navigation.teardown,
    tree.disposeTree,
    () => disposeConcivRouter(router),
    () => router.options.context.queryClient.clear(),
  ]
  const log = useLog()
  onCleanup(() => runDisposers(teardown, log))
  return tree.view
}

function followWidgetLog(client: EngineClient, platform: Pick<Platform, 'timings' | 'logRedact'>): WidgetLog {
  const logs = new AbortController()
  onCleanup(() => logs.abort())
  return startWidgetLog(client, logs.signal, {
    batchIntervalMs: platform.timings?.logBatchMs,
    redact: readLogRedact({config: platform.logRedact}),
  })
}

function callsOnceConnected(connection: () => EngineConnection): () => EngineConnection {
  return () => {
    const current = connection()
    return {
      ...current,
      link: {
        call: async (path, input, options) => {
          if (path[0] !== 'auth') await trustedAgain(current.trust, options.signal, engineConnected)
          options.signal?.throwIfAborted()
          return current.link.call(path, input, options)
        },
      },
    }
  }
}

function boundEngine(platform: Platform): Accessor<EngineBinding | undefined> {
  return createMemo(() => {
    const engine = platform.engine()
    return engine.kind === 'bound' ? engine : undefined
  })
}

function BoundApp(props: AppParts & EngineRpc & {binding: EngineBinding}): JSX.Element {
  const platform = untrack(() => props.platform)
  const first = untrack(() => props.binding)
  const engine = untrack(() => props.engine)
  const binding = (): EngineBinding => engine() ?? first
  const apiBase = (): string => binding().apiBase
  const connection = (): EngineConnection => binding().connection
  const client = untrack(() => props.client)
  const session = untrack(() => props.session)
  const log = useLog()
  const login = createEngineLogin(connection, platform.loginCode ?? consumeMagicLinkCode())
  const navigation = navigationHistory(platform, first.connection, log)
  const connectionGeneration = createMemo(
    on(apiBase, (_apiBase, _previous, generation: number | undefined) =>
      generation === undefined ? 0 : generation + 1,
    ),
  )
  const router = createConcivRouter({
    ...routerConfig(
      {
        platform,
        settings: untrack(() => props.settings),
        plugins: untrack(() => props.plugins),
        builtins: untrack(() => props.builtins),
      },
      client,
      navigation,
      session,
    ),
    connected: () => engineConnected(login.status()),
    apiBase,
    connection,
    connectionGeneration,
    login,
  })
  return renderRouter(router, navigation)
}

function ServersApp(props: AppParts & EngineRpc): JSX.Element {
  const platform = untrack(() => props.platform)
  const binding = untrack(() => props.engine)
  const connection = (): EngineConnection | undefined => binding()?.connection
  const client = untrack(() => props.client)
  const session = untrack(() => props.session)
  const navigation = {...navigationHistory(platform, undefined, useLog()), settled: Promise.resolve()}
  const router = createConcivRouter({
    ...routerConfig(
      {
        platform,
        settings: untrack(() => props.settings),
        plugins: untrack(() => props.plugins),
        builtins: untrack(() => props.builtins),
      },
      client,
      navigation,
      session,
    ),
    servers: true,
    connected: () => binding() !== undefined,
    apiBase: () => binding()?.apiBase ?? '',
    connection,
    bindApiBase: (nextApiBase, token) => {
      if (platform.connect === undefined) throw widgetErrors.CANNOT_BIND()
      if (binding() !== undefined) throw widgetErrors.ALREADY_BOUND()
      platform.connect(nextApiBase, token)
    },
  })
  return renderRouter(router, navigation)
}

export function ConcivApp(props: {platform: Platform}): JSX.Element {
  const platform = untrack(() => props.platform)
  const builtins = withShellBuiltins(platform.builtins)
  const plugins = reserveComposedPlugins(platform.plugins ?? [], builtins)
  styleRoot(platform.root)
  const settings = parseConcivSettings(JSON.stringify(platform.settings ?? {}))
  const first = untrack(platform.engine)
  const engine = boundEngine(platform)
  const session = {read: (): string | null => null}
  const client = makeEngineRpcClient(
    first.kind === 'bound' ? callsOnceConnected(() => (engine() ?? first).connection) : () => engine()?.connection,
    () => session.read(),
  )
  const parts = {platform, settings, plugins, builtins, client, session, engine}
  const navigation = platform.navigation
  const widget = typeof navigation === 'object' && 'widget' in navigation ? navigation.widget : undefined
  return (
    <WidgetLogContext.Provider value={followWidgetLog(client, platform)}>
      <BrowserTabProvider widget={widget}>
        <Show when={first.kind === 'bound' ? first : undefined} fallback={<ServersApp {...parts} />}>
          {(binding) => <BoundApp {...parts} binding={binding()} />}
        </Show>
      </BrowserTabProvider>
    </WidgetLogContext.Provider>
  )
}
