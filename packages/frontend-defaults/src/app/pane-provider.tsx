import type {JSX} from 'solid-js'
import {useRouter} from '@tanstack/solid-router'
import {useQueryClient} from '@conciv/client'
import type {SessionMeta} from '@conciv/protocol'
import {useAnnounce} from '../shell/notice-context.js'
import {useLiveSessions, usePaneChat} from './context.js'
import {useRpc} from './engine-provider.js'
import {useSessions} from './sessions-provider.js'
import {PaneContext, createChatScrollSlot, makePendingAttachmentQueue, type PaneContextValue} from './pane-context.js'
import {makeRefreshCoordinator} from '../pane/refresh-coordinator.js'
import {createPaneStatus} from './pane-status.js'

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

  const chat = usePaneChat(() => props.sessionId)
  const {status} = createPaneStatus({chat, ranBefore: () => (props.session?.lastRunAt ?? null) !== null})
  const coordinator = makeRefreshCoordinator({
    chat,
    liveSessions: useLiveSessions(),
    sessions: useSessions(),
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
      void router.navigate({to: '/panel'})
    },
    replaceSession: async (sessionId) => {
      if (props.onReplaceSession) return props.onReplaceSession(sessionId)
      await router.navigate({to: '/panel/$sessionId', params: {sessionId}, search: {new: sessionId}})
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
