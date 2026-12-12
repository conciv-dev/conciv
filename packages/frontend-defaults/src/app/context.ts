import {createContext, useContext, type Accessor, type Context} from 'solid-js'
import type {QueryClient, ChatSession, EngineConnectionTimings} from '@conciv/client'
import type {EngineClient} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {AppData} from '../data/app-data.js'
import type {ConcivSettings} from '../data/settings.js'
import type {LayerStack} from '@internal/frontend-app-api/lib/layers'
import type {LiveSessions, Sessions, WarmSession} from './sessions.js'
import type {Attention} from './attention.js'
import type {HostTheme} from '../lib/color-scheme.js'
import type {PreferencesApi} from '../settings/preferences-schema.js'
import type {ServerBinding} from '@internal/frontend-app-api/plugin/servers'
import type {LocalPersistence} from '@internal/frontend-app-api/persistence/storage'
import type {EngineReachability, EngineValue} from './engine-login.js'
import type {Shell} from '../shell/shell.js'
import type {ClaimedTab} from '../runtime/browser-tab/tab-claim-machine.js'
import {widgetErrors} from '@conciv/errors'

export type WidgetTimings = {
  engine?: Partial<EngineConnectionTimings>
  queryRetryDelayMs?: number
  picker?: {searchWaitMs?: number; previewWaitMs?: number}
  logBatchMs?: number
}

export type WidgetHost = {
  settings: ConcivSettings
  environment: {rootNode: ShadowRoot | Document; document: Document}
  grabProvider?: GrabProvider
  timings: WidgetTimings
}

export const WidgetHostContext = createContext<WidgetHost>()
export const QueryContext = createContext<QueryClient>()
export const EngineContext = createContext<EngineValue>()
export const PersistenceContext = createContext<{data: AppData; localPersistence: LocalPersistence}>()
export const PreferencesContext = createContext<{preferences: PreferencesApi; theme: Accessor<HostTheme>}>()
export const ShellContext = createContext<Shell>()
export const BrowserTabContext = createContext<ClaimedTab | undefined>()
export const SessionsContext = createContext<Sessions>()

function readProvided<Value>(context: Context<Value | undefined>, hook: string, provider: string): Value {
  const value = useContext(context)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook, provider})
  return value
}

export function useEngine(hook = 'useEngine'): EngineValue {
  return readProvided(EngineContext, hook, 'EngineProvider')
}

export function useBrowserTab(): ClaimedTab | undefined {
  return useContext(BrowserTabContext)
}

export function useRpc(): EngineClient {
  return useEngine('useRpc').rpc
}

export function useEngineReachability(): EngineReachability {
  return useEngine('useEngineReachability').reachability
}

export function useLocalPersistence(): LocalPersistence {
  return readProvided(PersistenceContext, 'useLocalPersistence', 'PersistenceProvider').localPersistence
}

export function useSettings(): ConcivSettings {
  return readProvided(WidgetHostContext, 'useSettings', 'the widget').settings
}

export function useAppData(): AppData {
  return readProvided(PersistenceContext, 'useAppData', 'PersistenceProvider').data
}

export function useTimings(): WidgetTimings {
  return readProvided(WidgetHostContext, 'useTimings', 'the widget').timings
}

export function useEnvironment(): WidgetHost['environment'] {
  return readProvided(WidgetHostContext, 'useEnvironment', 'the widget').environment
}

export function useLiveSessions(): LiveSessions {
  return readProvided(SessionsContext, 'useLiveSessions', 'SessionsProvider').liveSessions
}

export function usePaneChat(sessionId: Accessor<string>): Accessor<ChatSession> {
  return useLiveSessions().open(sessionId)
}

export function useWarmSession(): WarmSession {
  return readProvided(SessionsContext, 'useWarmSession', 'SessionsProvider').warmSession
}

export function useActiveSession(): Accessor<string | null> {
  return readProvided(SessionsContext, 'useActiveSession', 'SessionsProvider').activeSession
}

export function useAttention(): Attention {
  return readProvided(ShellContext, 'useAttention', 'ShellProvider').attention
}

export function useAppQueryClient(): QueryClient {
  return readProvided(QueryContext, 'useAppQueryClient', 'QueryProvider')
}

export function useShell(): Shell {
  return readProvided(ShellContext, 'useShell', 'ShellProvider')
}

export function useAnnounce(): (message: string, assertive?: boolean) => void {
  return readProvided(ShellContext, 'useAnnounce', 'ShellProvider').announce
}

export function useLayers(): LayerStack {
  return readProvided(ShellContext, 'useLayers', 'ShellProvider').layers
}

export function useSuppressed(): () => '' | undefined {
  return readProvided(ShellContext, 'useSuppressed', 'ShellProvider').suppressed
}

export function useConnected(): () => boolean {
  return useEngine('useConnected').connected
}

export function useArrivedFromConnect(): () => boolean {
  return readProvided(ShellContext, 'useArrivedFromConnect', 'ShellProvider').arrivedFromConnect
}

export function useConnectBinding(): {bind: (server: ServerBinding) => Promise<string>} {
  return {bind: readProvided(ShellContext, 'useConnectBinding', 'ShellProvider').connectBind}
}

export function useGrabProvider(): GrabProvider | undefined {
  return readProvided(WidgetHostContext, 'useGrabProvider', 'the widget').grabProvider
}

export function useConnectionGeneration(): () => number {
  return useEngine('useConnectionGeneration').connectionGeneration
}

export function useApiBase(): () => string {
  return useEngine('useApiBase').apiBase
}

export function useHostTheme(): Accessor<HostTheme> {
  return readProvided(PreferencesContext, 'useHostTheme', 'PreferencesProvider').theme
}

export function usePreferences(): PreferencesApi {
  return readProvided(PreferencesContext, 'usePreferences', 'PreferencesProvider').preferences
}
