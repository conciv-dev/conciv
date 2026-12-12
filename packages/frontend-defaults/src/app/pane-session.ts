import {createMemo, type Accessor} from 'solid-js'
import {useRouter} from '@tanstack/solid-router'
import {useQuery} from '@conciv/client'
import {createRunClock, formatElapsed, createSessionTotals} from '@conciv/ui-kit-chat'
import {useAnnounce, useAppData, useAppQueryClient, useLiveSessions, usePaneChat} from './context.js'
import {createChatScrollSlot, makePendingAttachmentQueue, type PaneContextValue} from './pane-context.js'
import {createPaneStatus} from './pane-status.js'
import {useStartSession} from './start-session.js'
import {makeRefreshCoordinator} from '../pane/refresh-coordinator.js'

export function createPaneSession(input: {sessionId: Accessor<string>; activeView: Accessor<string | null>}) {
  const appData = useAppData()
  const queryClient = useAppQueryClient()
  const announce = useAnnounce()
  const router = useRouter()
  const startSession = useStartSession()

  const chat = usePaneChat(input.sessionId)
  const session = useQuery(() => appData.utils.sessions.get.queryOptions({input: {sessionId: input.sessionId()}}))

  const coordinator = makeRefreshCoordinator({
    chat,
    liveSessions: useLiveSessions(),
    sessionId: input.sessionId,
    appData,
    queryClient,
    announce,
  })

  const {turns, status} = createPaneStatus({
    chat,
    ranBefore: () => (session.data?.lastRunAt ?? null) !== null,
  })
  const diff = createSessionTotals(turns)
  const clock = createRunClock(() => chat().runSource())
  const elapsedLabel = () => {
    const state = clock()
    return state.elapsedMs === null ? '--' : formatElapsed(state.elapsedMs)
  }

  const chatEntrance = createMemo<{view: string | null; cls: string}>(
    (prev) => ({
      view: input.activeView(),
      cls:
        input.activeView() === 'chat' && prev.view !== null && prev.view !== 'chat'
          ? 'animate-chat-slide-in-left animate-duration-[200ms] animate-ease-expo motion-reduce:animate-none'
          : '',
    }),
    {view: null, cls: ''},
  )

  const newSession = () =>
    startSession()
      .then(({sessionId}) => router.navigate({to: '/panel/$sessionId', params: {sessionId}}))
      .then(() => announce('Started a new session'))
      .catch(() => undefined)

  const pane: PaneContextValue = {
    chatEntrance: () => chatEntrance().cls,
    attachments: makePendingAttachmentQueue(),
    newSession: () => void newSession(),
    replaceSession: (sessionId) => router.navigate({to: '/panel/$sessionId', params: {sessionId}}),
    chat,
    refresh: coordinator.refresh,
    isRefreshing: coordinator.isRefreshing,
    status,
    ...createChatScrollSlot(),
  }

  return {pane, status, diff, elapsedLabel}
}
