import {createSignal, type Accessor} from 'solid-js'
import type {QueryClient, ChatSession, QueryUtils} from '@conciv/client'
import type {LiveSessions} from '../app/live-sessions.js'
import type {Sessions} from '../app/sessions-provider.js'

type RefreshCoordinator = {
  refresh: () => void
  isRefreshing: Accessor<boolean>
}

type RefreshCoordinatorDeps = {
  chat: Accessor<ChatSession>
  liveSessions: LiveSessions
  sessions: Sessions
  sessionId: Accessor<string>
  utils: QueryUtils
  queryClient: QueryClient
  announce: (message: string, assertive?: boolean) => void
}

type RefreshPhase = 'idle' | 'running'

export function makeRefreshCoordinator(deps: RefreshCoordinatorDeps): RefreshCoordinator {
  const [phase, setPhase] = createSignal<RefreshPhase>('idle')

  const run = async (): Promise<void> => {
    setPhase('running')
    deps.announce('Refreshing the conversation…')
    try {
      await Promise.all([
        deps.chat().refresh(),
        deps.sessions.refresh(deps.sessionId()),
        deps.queryClient.refetchQueries({
          queryKey: deps.utils.markers.list.key({input: {sessionId: deps.sessionId()}}),
        }),
      ])
      deps.announce('Conversation refreshed.')
    } catch {
      deps.announce('conciv could not refresh the conversation. Try again.', true)
    } finally {
      setPhase('idle')
    }
  }

  return {
    refresh: () => {
      if (phase() === 'running') return
      if (!deps.chat().loadFailed()) return void run()
      deps.announce('Refreshing the conversation…')
      deps.liveSessions.reopen(deps.sessionId())
    },
    isRefreshing: () => phase() === 'running',
  }
}
