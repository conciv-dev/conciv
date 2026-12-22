import {createMemo, type Accessor} from 'solid-js'
import {useRouter} from '@tanstack/solid-router'
import {useQueryClient} from '@conciv/client'
import type {SessionMeta} from '@conciv/protocol'
import {createRunClock, formatElapsed, createSessionTotals} from '@conciv/ui-kit-chat'
import {useAnnounce} from '../shell/notice-context.js'
import {useLiveSessions, usePaneChat} from './live-sessions.js'
import {useRpc} from './engine-provider.js'
import {createChatScrollSlot, makePendingAttachmentQueue, type PaneContextValue} from './pane-context.js'
import {createPaneStatus} from './pane-status.js'
import {makeRefreshCoordinator} from '../pane/refresh-coordinator.js'
import {useWidgetAddress} from '../lib/navigate.js'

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
