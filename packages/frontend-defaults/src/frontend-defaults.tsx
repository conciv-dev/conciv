import {Show, createMemo, createResource, createRoot, getOwner, on, onCleanup, untrack, type JSX} from 'solid-js'
import {RouterProvider, createBrowserHistory, type RouterHistory} from '@tanstack/solid-router'
import {
  createStoredHistory,
  engineHistoryAdapter,
  memoryHistoryAdapter,
  type HistoryTrust,
} from '@internal/storage-history'
import {makeEngineRpcClient, type EngineConnection, type EngineClient, type TrustStatus} from '@conciv/client'
import {createConcivRouter, disposeConcivRouter, type ConcivRouterConfig} from './router.js'
import {parseConcivSettings, type ConcivSettings} from './data/settings.js'
import {styleRoot} from './lib/shadow.js'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import {createEngineLogin, engineConnected} from './app/engine-login.js'
import {reserveComposedPlugins, type ComposedPlugin} from './runtime/plugin/root.js'
import {withShellBuiltins, type BuiltinPlugins} from './runtime/plugin/builtins.js'
import {PlatformProvider, type ConnectedEngine, type Platform} from './app/platform.js'
import {widgetErrors} from '@conciv/errors'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {BrowserTabProvider, useBrowserTab} from './runtime/browser-tab/browser-tab-provider.js'
import {WidgetLogProvider} from './app/widget-log-provider.js'
import {SetupErrorsProvider} from './app/setup-errors.js'
import {EngineProvider, useEngine} from './app/engine-provider.js'
import {DraftsProvider, useDrafts} from './app/drafts-provider.js'
import type {Log} from 'evlog'

export {createDraftStore, type DraftStore} from './runtime/persistence/drafts.js'
export {WIDGET_LAYER} from './lib/widget-layer.js'
export type {BuiltinPlugins, DeclaredToolGroup} from './runtime/plugin/builtins.js'
export type {ComposedPlugin} from './runtime/plugin/root.js'
export type {ConnectedEngine, EngineSource, Platform} from './app/platform.js'

type ConcivRouter = ReturnType<typeof createConcivRouter>

type AppParts = {
  platform: Platform
  settings: ConcivSettings
  plugins: readonly ComposedPlugin[]
  builtins: BuiltinPlugins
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
  if (typeof navigation === 'object') return {history: navigation.history, settled: Promise.resolve(), teardown: []}
  const {tab, persist} = useBrowserTab()
  const adapter =
    persist && connection !== undefined
      ? engineHistoryAdapter({
          rpc: makeEngineRpcClient(() => connection).history,
          key: {widget: platform.id, tab},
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

function BoundApp(props: AppParts & {firstEngine: ConnectedEngine}): JSX.Element {
  const platform = untrack(() => props.platform)
  const firstEngine = untrack(() => props.firstEngine)
  const {engine: connected, client, session} = useEngine()
  const engine = (): ConnectedEngine => connected() ?? firstEngine
  const apiBase = (): string => engine().apiBase
  const connection = (): EngineConnection => engine().connection
  const log = useLog()
  const login = createEngineLogin(connection, platform.loginCode ?? consumeMagicLinkCode())
  const navigation = navigationHistory(platform, firstEngine.connection, log)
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
    drafts: useDrafts().store,
  })
  return renderRouter(router, navigation)
}

function ServersApp(props: AppParts): JSX.Element {
  const platform = untrack(() => props.platform)
  const {engine, connect, client, session} = useEngine()
  const connection = (): EngineConnection | undefined => engine()?.connection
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
    connected: () => engine() !== undefined,
    apiBase: () => engine()?.apiBase ?? '',
    connection,
    bindApiBase: (nextApiBase, token) => {
      if (connect === undefined) throw widgetErrors.CANNOT_BIND()
      if (engine() !== undefined) throw widgetErrors.ALREADY_BOUND()
      connect(nextApiBase, token)
    },
    drafts: useDrafts().store,
  })
  return renderRouter(router, navigation)
}

export function ConcivApp(props: {platform: Platform}): JSX.Element {
  const platform = untrack(() => props.platform)
  const builtins = withShellBuiltins(platform.builtins)
  const plugins = reserveComposedPlugins(platform.plugins ?? [], builtins)
  styleRoot(platform.root)
  const settings = parseConcivSettings(JSON.stringify(platform.settings ?? {}))
  const parts = {platform, settings, plugins, builtins}
  return (
    <PlatformProvider value={platform}>
      <SetupErrorsProvider>
        <BrowserTabProvider>
          <EngineProvider>
            <WidgetLogProvider>
              <DraftsProvider>
                <Show when={untrack(useEngine().engine)} fallback={<ServersApp {...parts} />}>
                  {(engine) => <BoundApp {...parts} firstEngine={engine()} />}
                </Show>
              </DraftsProvider>
            </WidgetLogProvider>
          </EngineProvider>
        </BrowserTabProvider>
      </SetupErrorsProvider>
    </PlatformProvider>
  )
}
