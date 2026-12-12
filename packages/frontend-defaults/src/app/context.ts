import {createContext, onCleanup, useContext, type Accessor} from 'solid-js'
import type {QueryClient, ChatSession, EngineConnection, EngineTrust} from '@conciv/client'
import type {EngineClient} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import {useLog} from '@conciv/frontend-plugin-api/host'
import type {AppData} from '../data/app-data.js'
import type {ConcivSettings} from '../data/settings.js'
import type {Platform} from './platform.js'
import type {EngineLogin} from './engine-login.js'
import type {ComposedPlugin} from '../runtime/plugin/root.js'
import type {BuiltinPlugins} from '../runtime/plugin/builtins.js'
import type {LayerStack} from '@internal/frontend-app-api/lib/layers'
import type {LiveSessions} from './live-sessions.js'
import type {WarmSession} from './warm-session.js'
import type {Attention} from './attention.js'
import type {HostTheme} from '../lib/color-scheme.js'
import type {PreferencesApi} from '../settings/preferences-schema.js'
import type {ServerBinding} from '@internal/frontend-app-api/plugin/servers'
import type {LocalPersistence} from '@internal/frontend-app-api/persistence/storage'
import {widgetErrors} from '@conciv/errors'

type ConcivEnvironment = {rootNode: ShadowRoot | Document; document: Document}

type PanelKeyStatus = 'listed' | 'unlisted' | 'pending'

type PanelKeyLookup = (input: {readonly sessionId: string; readonly key: string}) => PanelKeyStatus

export type PluginPanels = {
  bind: (lookup: PanelKeyLookup) => () => void
  status: PanelKeyLookup
}

export type ConcivContextValue = {
  platform: Platform
  settings: ConcivSettings
  plugins: readonly ComposedPlugin[]
  builtins: BuiltinPlugins
  rpc: EngineClient
  bindActiveSession: (read: () => string | null) => void
  environment: ConcivEnvironment
  queryClient: QueryClient
  data: AppData
  login: EngineLogin | undefined
  servers: boolean
  trust: Accessor<EngineTrust | undefined>
  connected: () => boolean
  apiBase: () => string
  connection: () => EngineConnection | undefined
  connectionGeneration: () => number
  bindApiBase: ((apiBase: string, token: string | undefined) => void) | undefined
  localPersistence: LocalPersistence
  pluginPanels: PluginPanels
}

export const ConcivContext = createContext<ConcivContextValue>()

export function useConciv(): ConcivContextValue {
  const value = useContext(ConcivContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook: 'useConciv', provider: 'ConcivProvider'})
  return value
}

export function onCleanupLogged(release: () => void): void {
  const log = useLog()
  onCleanup(() => {
    try {
      release()
    } catch (error) {
      log.error({message: 'teardown step failed', action: 'widget', error})
    }
  })
}

export type AppContextValue = {
  liveSessions: LiveSessions
  warmSession: WarmSession
  activeSession: Accessor<string | null>
  attention: Attention
  announce: (message: string, assertive?: boolean) => void
  layers: LayerStack
  suppressed: () => '' | undefined
  arrivedFromConnect: () => boolean
  connectBind: (server: ServerBinding) => Promise<string>
  theme: Accessor<HostTheme>
  preferences: PreferencesApi
}

export const AppContext = createContext<AppContextValue>()

function useAppScope<Selected>(hook: string, select: (app: AppContextValue) => Selected): Selected {
  const value = useContext(AppContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook, provider: 'the app provider'})
  return select(value)
}

export function useRpc(): EngineClient {
  return useConciv().rpc
}

export function useLocalPersistence(): LocalPersistence {
  return useConciv().localPersistence
}

export function useSettings(): ConcivSettings {
  return useConciv().settings
}

export function useAppData(): AppData {
  return useConciv().data
}

export function useEnvironment(): ConcivEnvironment {
  return useConciv().environment
}

export function useLiveSessions(): LiveSessions {
  return useAppScope('useLiveSessions', (app) => app.liveSessions)
}

export function usePaneChat(sessionId: Accessor<string>): Accessor<ChatSession> {
  return useLiveSessions().open(sessionId)
}

export function useWarmSession(): WarmSession {
  return useAppScope('useWarmSession', (app) => app.warmSession)
}

export function useActiveSession(): Accessor<string | null> {
  return useAppScope('useActiveSession', (app) => app.activeSession)
}

export function useAttention(): Attention {
  return useAppScope('useAttention', (app) => app.attention)
}

export function useAppQueryClient(): QueryClient {
  return useConciv().queryClient
}

export function useAnnounce(): (message: string, assertive?: boolean) => void {
  return useAppScope('useAnnounce', (app) => app.announce)
}

export function useLayers(): LayerStack {
  return useAppScope('useLayers', (app) => app.layers)
}

export function useSuppressed(): () => '' | undefined {
  return useAppScope('useSuppressed', (app) => app.suppressed)
}

export function useConnected(): () => boolean {
  return useConciv().connected
}

export function useArrivedFromConnect(): () => boolean {
  return useAppScope('useArrivedFromConnect', (app) => app.arrivedFromConnect)
}

export function useConnectBinding(): {bind: (server: ServerBinding) => Promise<string>} {
  return useAppScope('useConnectBinding', (app) => ({bind: app.connectBind}))
}

export function useGrabProvider(): GrabProvider | undefined {
  return useConciv().platform.grabProvider
}

export function useConnectionGeneration(): () => number {
  return useConciv().connectionGeneration
}

export function useApiBase(): () => string {
  return useConciv().apiBase
}

export function useHostTheme(): Accessor<HostTheme> {
  return useAppScope('useHostTheme', (app) => app.theme)
}

export function usePreferences(): PreferencesApi {
  return useAppScope('usePreferences', (app) => app.preferences)
}
