import type {QueryUtils} from '@conciv/client'
import {type Accessor, createSignal} from 'solid-js'
import type {LiveSessions} from '../app/live-sessions.js'
import type {ChatSession, QueryClient, QueryKey} from '@conciv/client/solid'

type RefreshCoordinator = {
  refresh: () => void
  isRefreshing: Accessor<boolean>
}

type RefreshCoordinatorDeps = {
  chat: Accessor<ChatSession>
  liveSessions: LiveSessions
  sessionId: Accessor<string>
  utils: QueryUtils
  queryClient: QueryClient
  announce: (message: string, assertive?: boolean) => void
}

type RefreshPhase = 'idle' | 'running'

export function makeRefreshCoordinator(deps: RefreshCoordinatorDeps): RefreshCoordinator {
  const [phase, setPhase] = createSignal<RefreshPhase>('idle')

  const sessionQueryKeys = (): QueryKey[] => [
    deps.utils.sessions.list.key(),
    deps.utils.sessions.search.key(),
    deps.utils.sessions.get.key({input: {sessionId: deps.sessionId()}}),
    deps.utils.markers.list.key({input: {sessionId: deps.sessionId()}}),
  ]

  const run = async (): Promise<void> => {
    setPhase('running')
    deps.announce('Refreshing the conversation…')
    try {
      await Promise.all([
        deps.chat().refresh(),
        ...sessionQueryKeys().map((queryKey) => deps.queryClient.refetchQueries({queryKey})),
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
