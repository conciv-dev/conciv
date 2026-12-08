import {log} from 'evlog'
import {
  Show,
  createMemo,
  createRenderEffect,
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
import {createStoredHistory, SYSTEM_MOVE, type StoredHistory} from '@internal/storage-history'
import {
  makeEngineRpcClient,
  normalizeApiBase,
  startWidgetLog,
  trustedAgain,
  type EngineConnection,
  type EngineClient,
  type QueryClient,
} from '@conciv/client'
import {createConcivRouter, disposeConcivRouter, type ConcivRouterConfig} from './router.js'
import {parseConcivSettings, type ConcivSettings} from './data/settings.js'
import {styleRoot} from './lib/shadow.js'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import {createEngineLogin, engineConnected} from './app/engine-login.js'
import {reserveComposedPlugins, type ComposedPlugin} from './runtime/plugin/root.js'
import {withShellBuiltins, type BuiltinPlugins} from './runtime/plugin/builtins.js'
import type {EngineBinding, Platform} from './app/platform.js'
import {readLogLevel, readLogRedact} from '@conciv/types/config-types'
import {persistWidgetHistory, type WidgetHistoryKey} from './runtime/persistence/widget-history.js'
import {widgetErrors} from '@conciv/errors'

export {createDraftStore, openBrowserDraftStore, type DraftStore} from './runtime/persistence/drafts.js'
export {WIDGET_LAYER} from './lib/widget-layer.js'
export {createBrowserEngine, type BrowserEngine} from './app/browser-engine.js'
export {claimBrowserTab, type ClaimedTab} from './runtime/browser-tab/tab-claim.js'
export {readSessionStorage} from './runtime/persistence/session-storage.js'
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

function runDisposers(disposers: ReadonlyArray<() => void>): void {
  for (const dispose of disposers) {
    try {
      dispose()
    } catch (error) {
      log.error({action: 'widget', message: 'teardown step failed', error})
    }
  }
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
  connection: Accessor<EngineConnection>,
  key: WidgetHistoryKey | undefined,
): () => void {
  if (stored === undefined) return () => {}
  const bound = {close: () => {}}
  createRenderEffect(
    on(connection, (current) => {
      bound.close = persistWidgetHistory(stored, current, key)
      onCleanup(bound.close)
    }),
  )
  return () => bound.close()
}

function ownedHistoryTeardown(navigation: Navigation): ReadonlyArray<() => void> {
  const stored = navigation.stored
  return stored === undefined ? [] : [() => stored.history.destroy()]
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
      log.error({action: 'widget', message: 'the router did not load the widget’s first location', error})
    })
  })
}

function releaseQueries(queryClient: QueryClient): void {
  queryClient.setDefaultOptions({queries: {gcTime: 0}, mutations: {gcTime: 0}})
  queryClient
    .getQueryCache()
    .getAll()
    .forEach((query) => {
      query.gcTime = 0
    })
  queryClient
    .getMutationCache()
    .getAll()
    .forEach((mutation) => {
      mutation.gcTime = 0
    })
  queryClient.clear()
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
    ...ownedHistoryTeardown(navigation),
    tree.disposeTree,
    () => disposeConcivRouter(router),
    () => releaseQueries(router.options.context.queryClient),
  ]
  onCleanup(() => runDisposers(teardown))
  return tree.view
}

function readRebindApiBase(apiBase: string): string | undefined {
  try {
    return normalizeApiBase(apiBase)
  } catch (error) {
    log.error({action: 'rebind', message: 'the rebind names no engine base', apiBase, error})
    return undefined
  }
}

function followWidgetLog(
  client: EngineClient,
  connection: EngineConnection | undefined,
  platform: Pick<Platform, 'timings' | 'logLevel' | 'logRedact'>,
): void {
  const logs = new AbortController()
  startWidgetLog(client, connection, logs.signal, {
    batchIntervalMs: platform.timings?.logBatchMs,
    pageLevel: readLogLevel({config: platform.logLevel}),
    pageRedact: readLogRedact({config: platform.logRedact}),
  })
  onCleanup(() => logs.abort())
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

function BoundApp(props: AppParts & {binding: EngineBinding}): JSX.Element {
  const platform = untrack(() => props.platform)
  const first = untrack(() => props.binding)
  const engine = boundEngine(platform)
  const binding = (): EngineBinding => engine() ?? first
  const apiBase = (): string => binding().apiBase
  const connection = (): EngineConnection => binding().connection
  const session = {read: (): string | null => null}
  const client = makeEngineRpcClient(callsOnceConnected(connection), () => session.read())
  followWidgetLog(client, connection(), platform)
  const login = createEngineLogin(connection, platform.loginCode ?? consumeMagicLinkCode())
  const navigation = navigationHistory(platform.navigation)
  const leaveHistory = followWidgetHistory(navigation.stored, connection, widgetHistoryKey(platform))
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
    rebind,
  })
  async function rebind(asked: string): Promise<void> {
    if (asked === '') return
    const nextApiBase = readRebindApiBase(asked)
    if (nextApiBase === undefined || nextApiBase === apiBase()) return
    if (platform.connect === undefined) throw widgetErrors.CANNOT_BIND()
    const search = router.latestLocation.search
    leaveHistory()
    navigation.stored?.reset()
    await router.navigate({to: '/panel', search, replace: true, state: SYSTEM_MOVE}).catch((error: unknown) => {
      log.error({action: 'rebind', message: 'the widget did not leave this engine’s session before a rebind', error})
    })
    platform.connect(nextApiBase, undefined)
    router.options.context.queryClient.resetQueries().catch((error: unknown) => {
      log.error({action: 'rebind', message: 'the queries did not reset after a rebind', error})
    })
    const trusted = login.requestTrust().catch((error: unknown) => {
      log.error({action: 'rebind', message: 'the trust check after a rebind failed', error})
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
          action: 'rebind',
          message: 'the widget did not leave the other engine’s session after a rebind',
          error,
        })
      })
    await Promise.all([trusted, followed])
  }
  return renderRouter(router, navigation)
}

function ServersApp(props: AppParts): JSX.Element {
  const platform = untrack(() => props.platform)
  const binding = boundEngine(platform)
  const connection = (): EngineConnection | undefined => binding()?.connection
  const session = {read: (): string | null => null}
  const client = makeEngineRpcClient(connection, () => session.read())
  followWidgetLog(client, connection(), platform)
  const navigation = {...navigationHistory(platform.navigation), settled: Promise.resolve()}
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
    rebind: () => Promise.reject(widgetErrors.NO_ENGINE_TO_REBIND()),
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
  return (
    <Show
      when={first.kind === 'bound' ? first : undefined}
      fallback={<ServersApp platform={platform} settings={settings} plugins={plugins} builtins={builtins} />}
    >
      {(binding) => (
        <BoundApp platform={platform} settings={settings} plugins={plugins} builtins={builtins} binding={binding()} />
      )}
    </Show>
  )
}
