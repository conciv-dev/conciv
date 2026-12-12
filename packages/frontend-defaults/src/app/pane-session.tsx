import {createMemo, type JSX} from 'solid-js'
import {useRouter} from '@tanstack/solid-router'
import {useQuery} from '@conciv/client'
import {useAnnounce, useAppData, useAppQueryClient, useLiveSessions, usePaneChat} from './context.js'
import {PaneContext, createChatScrollSlot, makePendingAttachmentQueue, type PaneContextValue} from './pane-context.js'
import {createPaneStatus} from './pane-status.js'
import {useStartSession} from './start-session.js'
import {makeRefreshCoordinator} from '../pane/refresh-coordinator.js'

type PaneSessionInput = {
  readonly sessionId: string
  readonly activeView?: () => string | null
  readonly announceStart?: boolean
  readonly onNewSession?: () => void
  readonly onReplaceSession?: (sessionId: string) => Promise<void> | void
}

export function createPaneSession(input: PaneSessionInput) {
  const appData = useAppData()
  const queryClient = useAppQueryClient()
  const announce = useAnnounce()
  const router = useRouter()
  const startSession = useStartSession()
  const sessionId = () => input.sessionId

  const chat = usePaneChat(sessionId)
  const session = useQuery(() => appData.utils.sessions.get.queryOptions({input: {sessionId: sessionId()}}))

  const coordinator = makeRefreshCoordinator({
    chat,
    liveSessions: useLiveSessions(),
    sessionId,
    appData,
    queryClient,
    announce,
  })

  const {turns, status} = createPaneStatus({
    chat,
    ranBefore: () => (session.data?.lastRunAt ?? null) !== null,
  })

  const chatEntrance = createMemo<{view: string | null; cls: string}>(
    (prev) => {
      const view = input.activeView?.() ?? null
      return {view, cls: view === 'chat' && prev.view !== null && prev.view !== 'chat' ? 'anim-tab-left' : ''}
    },
    {view: null, cls: ''},
  )

  const openSession = (next: string) => router.navigate({to: '/panel/$sessionId', params: {sessionId: next}})

  const startNewSession = () =>
    startSession()
      .then(({sessionId: started}) => openSession(started))
      .then(() => input.announceStart && announce('Started a new session'))
      .catch(() => undefined)

  const pane: PaneContextValue = {
    chatEntrance: () => chatEntrance().cls,
    attachments: makePendingAttachmentQueue(),
    newSession: () => (input.onNewSession ? input.onNewSession() : void startNewSession()),
    replaceSession: async (next) => (input.onReplaceSession ? input.onReplaceSession(next) : openSession(next)),
    chat,
    refresh: coordinator.refresh,
    isRefreshing: coordinator.isRefreshing,
    status,
    ...createChatScrollSlot(),
  }

  return {pane, status, turns}
}

export function PaneProvider(props: Omit<PaneSessionInput, 'activeView' | 'announceStart'> & {children: JSX.Element}) {
  return <PaneContext.Provider value={createPaneSession(props).pane}>{props.children}</PaneContext.Provider>
}
