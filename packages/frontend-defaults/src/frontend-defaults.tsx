import {log} from 'evlog'
import {Show, createMemo, createRoot, getOwner, on, onCleanup, untrack, type Accessor, type JSX} from 'solid-js'
import {RouterProvider, createBrowserHistory, createMemoryHistory, type RouterHistory} from '@tanstack/solid-router'
import {
  makeEngineRpcClient,
  normalizeApiBase,
  startWidgetLog,
  type EngineConnection,
  type EngineClient,
} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import {createConcivRouter, disposeConcivRouter, type ConcivRouterConfig, type ConcivTimings} from './router.js'
import {OpaqueWidgetApp, type WidgetApp, type WidgetEngine, type WidgetPanel} from './app/widget-app.js'
import {parseConcivSettings, type ConcivSettings} from './data/settings.js'
import {styleRoot} from './lib/shadow.js'
import {createEngineLogin, engineConnected, startEngineLogin} from './app/engine-login.js'
import {reserveComposedPlugins, type ComposedPlugin} from './runtime/plugin/root.js'
import {withShellBuiltins, type BuiltinPlugins} from './runtime/plugin/builtins.js'
import type {DraftStore} from './runtime/persistence/drafts.js'
import {keepLastScreen, readLastScreen} from './runtime/persistence/last-screen.js'
import {widgetErrors} from '@conciv/errors'

export {createDraftStore, openBrowserDraftStore, type DraftStore} from './runtime/persistence/drafts.js'
export {WIDGET_LAYER} from './lib/widget-layer.js'
export {OpaqueWidgetApp, type InternalWidgetApp, type WidgetApp} from './app/widget-app.js'
export {createBrowserEngine, type BrowserEngine} from './app/browser-engine.js'
export {keepLastScreen} from './runtime/persistence/last-screen.js'
export type {BuiltinPlugins, DeclaredToolGroup} from './runtime/plugin/builtins.js'
export type {ComposedPlugin} from './runtime/plugin/root.js'

export type EngineBinding = {readonly apiBase: string; readonly connection: EngineConnection}

export type PlatformEngine = ({readonly kind: 'bound'} & EngineBinding) | {readonly kind: 'servers'}

export type Platform = {
  instance: string
  ref?: (app: WidgetApp) => void
  engine: Accessor<PlatformEngine>
  connect?: (apiBase: string, token: string | undefined) => void
  navigation: 'tab' | 'browser' | {history: RouterHistory}
  root: ShadowRoot | Document
  settings?: ConcivSettingsInit
  plugins?: readonly ComposedPlugin[]
  builtins?: BuiltinPlugins
  grabProvider?: GrabProvider
  onInteractive?: () => void
  timings?: ConcivTimings
  draftStore?: (writable: () => boolean) => DraftStore | undefined
}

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

function tabHistory(): RouterHistory {
  const history = createMemoryHistory({initialEntries: [readLastScreen()]})
  history.subscribe(({location}) => keepLastScreen(location.href))
  return history
}

function navigationHistory(navigation: Platform['navigation']): RouterHistory {
  if (navigation === 'browser') return createBrowserHistory()
  if (navigation === 'tab') return tabHistory()
  return navigation.history
}

function routerConfig(
  parts: AppParts,
  rpc: EngineClient,
  history: RouterHistory,
  session: {read: () => string | null},
) {
  return {
    rpc,
    history,
    instance: parts.platform.instance,
    environment: {rootNode: parts.platform.root, document},
    settings: parts.settings,
    plugins: parts.plugins,
    builtins: parts.builtins,
    grabProvider: parts.platform.grabProvider,
    notifyInteractive: parts.platform.onInteractive,
    timings: parts.platform.timings,
    draftStore: parts.platform.draftStore,
    bindActiveSession: (read: () => string | null) => {
      session.read = read
    },
  } satisfies Partial<ConcivRouterConfig>
}

function renderRouter(router: ConcivRouter, closeFirst: ReadonlyArray<() => void>): JSX.Element {
  const tree = createRoot((disposeTree) => ({disposeTree, view: <RouterProvider router={router} />}), getOwner())
  const teardown = [
    ...closeFirst,
    tree.disposeTree,
    () => disposeConcivRouter(router),
    () => router.options.context.queryClient.clear(),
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
  timings: ConcivTimings | undefined,
): void {
  const logs = new AbortController()
  startWidgetLog(client, connection, logs.signal, {batchIntervalMs: timings?.logBatchMs})
  onCleanup(() => logs.abort())
}

function handOver(platform: Platform, panel: WidgetPanel, engine: WidgetEngine): void {
  platform.ref?.(OpaqueWidgetApp.createInstance('v1', {panel, engine}))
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
  const client = makeEngineRpcClient(connection, () => session.read())
  followWidgetLog(client, connection(), platform.timings)
  const login = createEngineLogin(connection)
  startEngineLogin(login)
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
      navigationHistory(platform.navigation),
      session,
    ),
    ref: (panel) => handOver(platform, panel, {rebind}),
    connected: () => engineConnected(login.status()),
    apiBase,
    connection,
    connectionGeneration,
    login,
  })
  async function rebind(asked: string): Promise<void> {
    if (asked === '') return
    const nextApiBase = readRebindApiBase(asked)
    if (nextApiBase === undefined || nextApiBase === apiBase()) return
    if (platform.connect === undefined) {
      log.error({action: 'rebind', message: 'this host cannot rebind the widget', apiBase: nextApiBase})
      return
    }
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
        search: (previous) => (previous.core === undefined ? previous : {...previous, core: nextApiBase}),
        replace: true,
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
  return renderRouter(router, [])
}

function ServersApp(props: AppParts): JSX.Element {
  const platform = untrack(() => props.platform)
  const binding = boundEngine(platform)
  const connection = (): EngineConnection | undefined => binding()?.connection
  const session = {read: (): string | null => null}
  const client = makeEngineRpcClient(connection, () => session.read())
  followWidgetLog(client, connection(), platform.timings)
  const router = createConcivRouter({
    ...routerConfig(
      {
        platform,
        settings: untrack(() => props.settings),
        plugins: untrack(() => props.plugins),
        builtins: untrack(() => props.builtins),
      },
      client,
      navigationHistory(platform.navigation),
      session,
    ),
    ref: (panel) => handOver(platform, panel, {rebind: async () => {}}),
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
  return renderRouter(router, [])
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
