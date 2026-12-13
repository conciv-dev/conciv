import {Show, createMemo, createResource, on, onCleanup, untrack, type JSX} from 'solid-js'
import {RouterProvider} from '@tanstack/solid-router'
import type {EngineConnection} from '@conciv/client'
import {createConcivRouter} from './router.js'
import {parseConcivSettings, type ConcivSettings} from './data/settings.js'
import {styleRoot} from './lib/shadow.js'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import {createEngineLogin, engineConnected} from './app/engine-login.js'
import {reserveComposedPlugins, type ComposedPlugin} from './runtime/plugin/root.js'
import {withShellBuiltins, type BuiltinPlugins} from './runtime/plugin/builtins.js'
import {PlatformProvider, usePlatform, type ConnectedEngine, type Platform} from './app/platform.js'
import {widgetErrors} from '@conciv/errors'
import {BrowserTabProvider} from './runtime/browser-tab/browser-tab-provider.js'
import {WidgetLogProvider} from './app/widget-log-provider.js'
import {SetupErrorsProvider} from './app/setup-errors.js'
import {EngineProvider, useEngine} from './app/engine-provider.js'
import {DraftsProvider} from './app/drafts-provider.js'
import {QueryProvider} from './app/query-provider.js'
import {HistoryProvider, useHistory} from './app/history-provider.js'
import {AppDataProvider} from './app/app-data-provider.js'

export {createDraftStore, type DraftStore} from './runtime/persistence/drafts.js'
export {WIDGET_LAYER} from './lib/widget-layer.js'
export type {BuiltinPlugins, DeclaredToolGroup} from './runtime/plugin/builtins.js'
export type {ComposedPlugin} from './runtime/plugin/root.js'
export type {ConnectedEngine, EngineSource, Platform} from './app/platform.js'

type ConcivRouter = ReturnType<typeof createConcivRouter>

type AppParts = {
  settings: ConcivSettings
  plugins: readonly ComposedPlugin[]
  builtins: BuiltinPlugins
}

function loadKnownLocation(router: ConcivRouter, settled: Promise<void>, unmounted: AbortSignal): Promise<void> {
  return settled.then(() => {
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

function RouterView(props: {router: ConcivRouter}): JSX.Element {
  const router = untrack(() => props.router)
  const {settled} = useHistory()
  const unmounted = new AbortController()
  onCleanup(() => unmounted.abort())
  const [known] = createResource(() => loadKnownLocation(router, settled, unmounted.signal))
  return (
    <Show when={known.state === 'ready'}>
      <RouterProvider router={router} />
    </Show>
  )
}

function BoundApp(props: AppParts & {firstEngine: ConnectedEngine}): JSX.Element {
  const firstEngine = untrack(() => props.firstEngine)
  const {engine: connected} = useEngine()
  const engine = (): ConnectedEngine => connected() ?? firstEngine
  const apiBase = (): string => engine().apiBase
  const connection = (): EngineConnection => engine().connection
  const login = createEngineLogin(connection, usePlatform().loginCode ?? consumeMagicLinkCode())
  const connectionGeneration = createMemo(
    on(apiBase, (_apiBase, _previous, generation: number | undefined) =>
      generation === undefined ? 0 : generation + 1,
    ),
  )
  const router = createConcivRouter({
    settings: untrack(() => props.settings),
    plugins: untrack(() => props.plugins),
    builtins: untrack(() => props.builtins),
    connected: () => engineConnected(login.status()),
    apiBase,
    connection,
    connectionGeneration,
    login,
  })
  return <RouterView router={router} />
}

function ServersApp(props: AppParts): JSX.Element {
  const {engine, connect} = useEngine()
  const router = createConcivRouter({
    settings: untrack(() => props.settings),
    plugins: untrack(() => props.plugins),
    builtins: untrack(() => props.builtins),
    servers: true,
    connected: () => engine() !== undefined,
    apiBase: () => engine()?.apiBase ?? '',
    connection: () => engine()?.connection,
    bindApiBase: (nextApiBase, token) => {
      if (connect === undefined) throw widgetErrors.CANNOT_BIND()
      if (engine() !== undefined) throw widgetErrors.ALREADY_BOUND()
      connect(nextApiBase, token)
    },
  })
  return <RouterView router={router} />
}

export function ConcivApp(props: {platform: Platform}): JSX.Element {
  const platform = untrack(() => props.platform)
  const builtins = withShellBuiltins(platform.builtins)
  const plugins = reserveComposedPlugins(platform.plugins ?? [], builtins)
  styleRoot(platform.root)
  const settings = parseConcivSettings(JSON.stringify(platform.settings ?? {}))
  const parts = {settings, plugins, builtins}
  return (
    <PlatformProvider value={platform}>
      <SetupErrorsProvider>
        <BrowserTabProvider>
          <EngineProvider>
            <WidgetLogProvider>
              <DraftsProvider>
                <QueryProvider>
                  <HistoryProvider>
                    <AppDataProvider>
                      <Show when={untrack(useEngine().engine)} fallback={<ServersApp {...parts} />}>
                        {(engine) => <BoundApp {...parts} firstEngine={engine()} />}
                      </Show>
                    </AppDataProvider>
                  </HistoryProvider>
                </QueryProvider>
              </DraftsProvider>
            </WidgetLogProvider>
          </EngineProvider>
        </BrowserTabProvider>
      </SetupErrorsProvider>
    </PlatformProvider>
  )
}
