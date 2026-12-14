import {createContext, useContext, type Accessor} from 'solid-js'
import type {ChatSession} from '@conciv/client'
import type {LiveSessions} from './live-sessions.js'
import type {WarmSession} from './warm-session.js'
import type {ServerBinding} from '@internal/frontend-app-api/plugin/servers'
import {widgetErrors} from '@conciv/errors'

export type AppContextValue = {
  liveSessions: LiveSessions
  warmSession: WarmSession
  activeSession: Accessor<string | null>
  arrivedFromConnect: () => boolean
  connectBind: (server: ServerBinding) => Promise<string>
}

export const AppContext = createContext<AppContextValue>()

function useAppScope<Selected>(hook: string, select: (app: AppContextValue) => Selected): Selected {
  const value = useContext(AppContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook, provider: 'the app provider'})
  return select(value)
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

export function useArrivedFromConnect(): () => boolean {
  return useAppScope('useArrivedFromConnect', (app) => app.arrivedFromConnect)
}

export function useConnectBinding(): {bind: (server: ServerBinding) => Promise<string>} {
  return useAppScope('useConnectBinding', (app) => ({bind: app.connectBind}))
}
