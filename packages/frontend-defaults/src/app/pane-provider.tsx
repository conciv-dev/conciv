import type {JSX} from 'solid-js'
import {useRpc} from './engine-provider.js'
import {useRouter} from '@tanstack/solid-router'
import type {SessionMeta} from '@conciv/protocol'
import {createPaneStatus} from './pane-status.js'
import {useQueryClient} from '@conciv/client/solid'
import {useWidgetAddress} from '../lib/navigate.js'
import {useAnnounce} from '../shell/notice-context.js'
import {useLiveSessions, usePaneChat} from './live-sessions.js'
import {makeRefreshCoordinator} from '../pane/refresh-coordinator.js'
import {createChatScrollSlot, makePendingAttachmentQueue, PaneContext, type PaneContextValue} from './pane-context.js'

export function PaneProvider(props: {
  sessionId: string
  session: SessionMeta | undefined
  onNewSession?: () => void
  onReplaceSession?: (sessionId: string) => Promise<void> | void
  children: JSX.Element
}): JSX.Element {
  const {utils} = useRpc()
  const queryClient = useQueryClient()
  const announce = useAnnounce()
  const router = useRouter()
  const {navigate} = useWidgetAddress('pane')

  const chat = usePaneChat(() => props.sessionId)
  const {status} = createPaneStatus({chat, ranBefore: () => (props.session?.lastRunAt ?? null) !== null})
  const coordinator = makeRefreshCoordinator({
    chat,
    liveSessions: useLiveSessions(),
    sessionId: () => props.sessionId,
    utils,
    queryClient,
    announce,
  })

  const value: PaneContextValue = {
    chatEntrance: () => '',
    attachments: makePendingAttachmentQueue(),
    newSession: () => {
      if (props.onNewSession) {
        props.onNewSession()
        return
      }
      navigate({to: '/panel', search: {open: true}})
    },
    replaceSession: async (sessionId) => {
      if (props.onReplaceSession) return props.onReplaceSession(sessionId)
      await router.navigate({to: '/panel/$sessionId', params: {sessionId}, search: {new: sessionId, open: true}})
    },
    chat,
    session: () => props.session,
    refresh: coordinator.refresh,
    isRefreshing: coordinator.isRefreshing,
    status,
    ...createChatScrollSlot(),
  }

  return <PaneContext.Provider value={value}>{props.children}</PaneContext.Provider>
}
