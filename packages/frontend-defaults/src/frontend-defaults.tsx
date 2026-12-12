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
  trustedAgain,
  type EngineConnection,
  type EngineClient,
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
import {persistWidgetHistory, type WidgetHistoryKey} from './runtime/persistence/widget-history.js'
import {widgetErrors} from '@conciv/errors'
import {useLog, WidgetLogContext} from '@conciv/frontend-plugin-api/host'
import type {WidgetId} from '@conciv/protocol/schema/browser-tab'
import {createBrowserTabClaim} from './runtime/browser-tab/browser-tab-claim.js'
import type {ClaimedTab} from './runtime/browser-tab/tab-claim.js'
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
  readonly stored: StoredHistory | undefined
  readonly settled: Promise<void>
}

function navigationHistory(navigation: Platform['navigation']): Navigation {
  if (navigation === 'browser') return {history: createBrowserHistory(), stored: undefined, settled: Promise.resolve()}
  if ('history' in navigation) return {history: navigation.history, stored: undefined, settled: Promise.resolve()}
  const stored = createStoredHistory()
  return {history: stored.history, stored, settled: stored.settled}
}

function namedWidget(navigation: Platform['navigation']): WidgetId | undefined {
  return navigation === 'browser' || 'history' in navigation ? undefined : navigation.widget
}

function widgetHistoryKey(widget: WidgetId | undefined, claimed: ClaimedTab): WidgetHistoryKey | undefined {
  return widget === undefined || !claimed.persist ? undefined : {widget, tab: claimed.tab}
}

function followWidgetHistory(
  stored: StoredHistory | undefined,
  connection: Accessor<EngineConnection>,
  widget: WidgetId | undefined,
  claim: Accessor<ClaimedTab | undefined>,
): () => void {
  if (stored === undefined) return () => {}
  const bound = {close: () => {}}
  createRenderEffect(
    on([connection, claim], ([current, claimed]) => {
      if (claimed === undefined) return
      bound.close = persistWidgetHistory(stored, current, widgetHistoryKey(widget, claimed))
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
  browserTab: Accessor<ClaimedTab | undefined>,
) {
  return {
    rpc,
    browserTab,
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
    ...ownedHistoryTeardown(navigation),
    tree.disposeTree,
    () => disposeConcivRouter(router),
    () => router.options.context.queryClient.clear(),
  ]
  const log = useLog()
  onCleanup(() => runDisposers(teardown, log))
  return tree.view
}

function readRebindApiBase(apiBase: string, log: Log): string | undefined {
  try {
    return normalizeApiBase(apiBase)
  } catch (error) {
    log.error({message: 'the rebind names no engine base', action: 'rebind', apiBase, error})
    return undefined
  }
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
  const navigation = navigationHistory(platform.navigation)
  const widget = namedWidget(platform.navigation)
  const browserTab = createBrowserTabClaim(widget)
  const leaveHistory = followWidgetHistory(navigation.stored, connection, widget, browserTab)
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
      browserTab,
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
    router.options.context.queryClient.resetQueries().catch((error: unknown) => {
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
  return renderRouter(router, navigation)
}

function ServersApp(props: AppParts & EngineRpc): JSX.Element {
  const platform = untrack(() => props.platform)
  const binding = untrack(() => props.engine)
  const connection = (): EngineConnection | undefined => binding()?.connection
  const client = untrack(() => props.client)
  const session = untrack(() => props.session)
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
      createBrowserTabClaim(undefined),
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
  const engine = boundEngine(platform)
  const session = {read: (): string | null => null}
  const client = makeEngineRpcClient(
    first.kind === 'bound' ? callsOnceConnected(() => (engine() ?? first).connection) : () => engine()?.connection,
    () => session.read(),
  )
  const parts = {platform, settings, plugins, builtins, client, session, engine}
  return (
    <WidgetLogContext.Provider value={followWidgetLog(client, platform)}>
      <Show when={first.kind === 'bound' ? first : undefined} fallback={<ServersApp {...parts} />}>
        {(binding) => <BoundApp {...parts} binding={binding()} />}
      </Show>
    </WidgetLogContext.Provider>
  )
}
