import {useRpc} from './engine-provider.js'
import {useRouter} from '@tanstack/solid-router'
import type {SessionMeta} from '@conciv/protocol'
import {createPaneStatus} from './pane-status.js'
import {type Accessor, createMemo} from 'solid-js'
import {useQueryClient} from '@conciv/client/solid'
import {useWidgetAddress} from '../lib/navigate.js'
import {useAnnounce} from '../shell/notice-context.js'
import {useLiveSessions, usePaneChat} from './live-sessions.js'
import {makeRefreshCoordinator} from '../pane/refresh-coordinator.js'
import {createRunClock, createSessionTotals, formatElapsed} from '@conciv/ui-kit-chat'
import {createChatScrollSlot, makePendingAttachmentQueue, type PaneContextValue} from './pane-context.js'

export function createPaneSession(input: {
  sessionId: Accessor<string>
  session: Accessor<SessionMeta | undefined>
  activeView: Accessor<string | null>
}) {
  const {utils} = useRpc()
  const queryClient = useQueryClient()
  const announce = useAnnounce()
  const router = useRouter()
  const {navigate} = useWidgetAddress('pane')

  const chat = usePaneChat(input.sessionId)

  const coordinator = makeRefreshCoordinator({
    chat,
    liveSessions: useLiveSessions(),
    sessionId: input.sessionId,
    utils,
    queryClient,
    announce,
  })

  const {turns, status} = createPaneStatus({
    chat,
    ranBefore: () => (input.session()?.lastRunAt ?? null) !== null,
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
    navigate({to: '/panel'}).then((arrived) => {
      if (arrived) announce('Started a new session')
    })

  const pane: PaneContextValue = {
    chatEntrance: () => chatEntrance().cls,
    attachments: makePendingAttachmentQueue(),
    newSession: () => newSession(),
    replaceSession: (sessionId) =>
      router.navigate({to: '/panel/$sessionId', params: {sessionId}, search: (prev) => ({...prev, new: sessionId})}),
    chat,
    session: input.session,
    refresh: coordinator.refresh,
    isRefreshing: coordinator.isRefreshing,
    status,
    ...createChatScrollSlot(),
  }

  return {pane, status, diff, elapsedLabel}
}
