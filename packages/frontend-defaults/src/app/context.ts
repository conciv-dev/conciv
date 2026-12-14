import {createContext, useContext, type Accessor} from 'solid-js'
import type {ChatSession} from '@conciv/client'
import type {ConcivSettings} from '../data/settings.js'
import type {LiveSessions} from './live-sessions.js'
import type {WarmSession} from './warm-session.js'
import type {Attention} from './attention.js'
import type {HostTheme} from '../lib/color-scheme.js'
import type {PreferencesApi} from '../settings/preferences-schema.js'
import type {ServerBinding} from '@internal/frontend-app-api/plugin/servers'
import type {LocalPersistence} from '@internal/frontend-app-api/persistence/storage'
import {widgetErrors} from '@conciv/errors'

export type AppContextValue = {
  settings: ConcivSettings
  liveSessions: LiveSessions
  warmSession: WarmSession
  activeSession: Accessor<string | null>
  attention: Attention
  announce: (message: string, assertive?: boolean) => void
  arrivedFromConnect: () => boolean
  connectBind: (server: ServerBinding) => Promise<string>
  theme: Accessor<HostTheme>
  preferences: PreferencesApi
  localPersistence: LocalPersistence
}

export const AppContext = createContext<AppContextValue>()

function useAppScope<Selected>(hook: string, select: (app: AppContextValue) => Selected): Selected {
  const value = useContext(AppContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook, provider: 'the app provider'})
  return select(value)
}

export function useLocalPersistence(): LocalPersistence {
  return useAppScope('useLocalPersistence', (app) => app.localPersistence)
}

export function useSettings(): ConcivSettings {
  return useAppScope('useSettings', (app) => app.settings)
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

export function useAnnounce(): (message: string, assertive?: boolean) => void {
  return useAppScope('useAnnounce', (app) => app.announce)
}

export function useArrivedFromConnect(): () => boolean {
  return useAppScope('useArrivedFromConnect', (app) => app.arrivedFromConnect)
}

export function useConnectBinding(): {bind: (server: ServerBinding) => Promise<string>} {
  return useAppScope('useConnectBinding', (app) => ({bind: app.connectBind}))
}

export function useHostTheme(): Accessor<HostTheme> {
  return useAppScope('useHostTheme', (app) => app.theme)
}

export function usePreferences(): PreferencesApi {
  return useAppScope('usePreferences', (app) => app.preferences)
}
