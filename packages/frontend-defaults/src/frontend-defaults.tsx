import {createMemo, on, onCleanup, splitProps, untrack, type Accessor, type JSX, type ParentProps} from 'solid-js'
import {
  QueryClient,
  QueryClientProvider,
  makeEngineRpcClient,
  setupEngineReachability,
  trustedAgain,
  type EngineConnection,
  type EngineClient,
  type EngineTrust,
} from '@conciv/client'
import {createLocalPersistence} from '@internal/frontend-app-api/persistence/storage'
import {parseConcivSettings} from './data/settings.js'
import {consumeMagicLinkCode} from '@conciv/client/magic-link'
import {startWidgetLog, type WidgetLog} from '@internal/log/client'
import {createEngineLogin, engineConnected, engineLocked} from './app/engine-login.js'
import {reserveComposedPlugins} from './runtime/plugin/root.js'
import {withShellBuiltins} from './runtime/plugin/builtins.js'
import type {EngineBinding, Platform} from './app/platform.js'
import {readLogRedact} from '@conciv/types/config-types'
import {widgetErrors} from '@conciv/errors'
import {WidgetLogContext} from '@conciv/frontend-plugin-api/host'
import {makeAppData} from './data/app-data.js'
import {ConcivContext, onCleanupLogged, type ConcivContextValue, type PluginPanels} from './app/context.js'

export {createDraftStore, openBrowserDraftStore, type DraftStore} from './runtime/persistence/drafts.js'
export {WIDGET_LAYER} from './lib/widget-layer.js'
export {createBrowserEngine, type BrowserEngine} from './app/browser-engine.js'
export {claimBrowserTab, type ClaimedTab} from './runtime/browser-tab/tab-claim.js'
export {readSessionStorage} from './runtime/persistence/session-storage.js'
export type {BuiltinPlugins, DeclaredToolGroup} from './runtime/plugin/builtins.js'
export type {ComposedPlugin} from './runtime/plugin/root.js'
export type {EngineBinding, Platform, PlatformEngine} from './app/platform.js'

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

function holdEngine(connection: EngineConnection | undefined): EngineTrust | undefined {
  if (connection === undefined) return undefined
  onCleanup(setupEngineReachability(connection))
  return connection.trust
}

function createPluginPanels(): PluginPanels {
  const bound: {lookup?: Parameters<PluginPanels['bind']>[0]} = {}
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

type EngineRpc = {
  rpc: EngineClient
  session: {read: () => string | null}
  engine: Accessor<EngineBinding | undefined>
}

function ConcivResources(props: ParentProps<EngineRpc & {platform: Platform}>): JSX.Element {
  const platform = untrack(() => props.platform)
  const rpc = untrack(() => props.rpc)
  const session = untrack(() => props.session)
  const engine = untrack(() => props.engine)
  const builtins = withShellBuiltins(platform.builtins)
  const plugins = reserveComposedPlugins(platform.plugins ?? [], builtins)
  const settings = parseConcivSettings(JSON.stringify(platform.settings ?? {}))
  const first = untrack(platform.engine)
  const binding = (): EngineBinding | undefined => engine() ?? (first.kind === 'bound' ? first : undefined)
  const apiBase = (): string => binding()?.apiBase ?? ''
  const connection = (): EngineConnection | undefined => binding()?.connection
  const login =
    first.kind === 'bound'
      ? createEngineLogin(() => (engine() ?? first).connection, platform.loginCode ?? consumeMagicLinkCode())
      : undefined
  const apiBaseGeneration = createMemo(
    on(apiBase, (_apiBase, _previous, generation: number | undefined) =>
      generation === undefined ? 0 : generation + 1,
    ),
  )
  const connectionGeneration = first.kind === 'bound' ? apiBaseGeneration : () => 0
  const retryDelay = platform.timings?.queryRetryDelayMs
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {staleTime: Infinity, refetchOnWindowFocus: 'always', ...(retryDelay === undefined ? {} : {retryDelay})},
    },
  })
  onCleanupLogged(() => queryClient.clear())
  const trust = createMemo(() => holdEngine(connection()))
  const lockedOut = (): boolean => {
    const current = untrack(trust)
    return current !== undefined && engineLocked(current.status())
  }
  const data = makeAppData(rpc, queryClient, platform.draftStore?.(() => !lockedOut()) ?? null, lockedOut, apiBase)
  onCleanupLogged(data.dispose)
  const value: ConcivContextValue = {
    platform,
    settings,
    plugins,
    builtins,
    rpc,
    bindActiveSession: (read) => {
      session.read = read
    },
    environment: {rootNode: platform.root, document},
    queryClient,
    data,
    login,
    servers: first.kind === 'servers',
    trust,
    connected: login === undefined ? () => binding() !== undefined : () => engineConnected(login.status()),
    apiBase,
    connection,
    connectionGeneration,
    bindApiBase:
      first.kind === 'servers'
        ? (nextApiBase, token) => {
            if (platform.connect === undefined) throw widgetErrors.CANNOT_BIND()
            if (binding() !== undefined) throw widgetErrors.ALREADY_BOUND()
            platform.connect(nextApiBase, token)
          }
        : undefined,
    localPersistence: createLocalPersistence(),
    pluginPanels: createPluginPanels(),
  }
  return (
    <ConcivContext.Provider value={value}>
      <QueryClientProvider client={queryClient}>{props.children}</QueryClientProvider>
    </ConcivContext.Provider>
  )
}

export function ConcivProvider(props: ParentProps<Platform>): JSX.Element {
  const [local, platform] = splitProps(props, ['children'])
  const first = untrack(() => platform.engine())
  const engine = boundEngine(platform)
  const session = {read: (): string | null => null}
  const rpc = makeEngineRpcClient(
    first.kind === 'bound' ? callsOnceConnected(() => (engine() ?? first).connection) : () => engine()?.connection,
    () => session.read(),
  )
  return (
    <WidgetLogContext.Provider value={followWidgetLog(rpc, platform)}>
      <ConcivResources platform={platform} rpc={rpc} session={session} engine={engine}>
        {local.children}
      </ConcivResources>
    </WidgetLogContext.Provider>
  )
}
