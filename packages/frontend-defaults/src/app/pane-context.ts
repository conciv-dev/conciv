import {createStore} from 'solid-js/store'
import {widgetErrors} from '@conciv/errors'
import type {SessionMeta} from '@conciv/protocol'
import type {ChatSession} from '@conciv/client/solid'
import type {TitleBarScroll} from '../shell/title-bar/fold.types.js'
import {type Accessor, createContext, onCleanup, useContext} from 'solid-js'
import type {SessionStatus, ViewportContextValue} from '@conciv/ui-kit-chat'

type PendingAttachmentQueue = {
  enqueue: (file: File) => void
  drain: () => File[]
}

export type PaneContextValue = {
  chatEntrance: Accessor<string>
  attachments: PendingAttachmentQueue
  newSession: () => void
  replaceSession: (sessionId: string) => Promise<void>
  chat: Accessor<ChatSession>
  session: Accessor<SessionMeta | undefined>
  refresh: () => void
  isRefreshing: Accessor<boolean>
  status: Accessor<SessionStatus>
  chatScroll: Accessor<TitleBarScroll | undefined>
  showChatScroll: (scroll: TitleBarScroll) => void
}

export function makePendingAttachmentQueue(): PendingAttachmentQueue {
  const files: File[] = []
  return {
    enqueue: (file) => {
      files.push(file)
    },
    drain: () => files.splice(0),
  }
}

export function threadScroll(viewport: ViewportContextValue): TitleBarScroll {
  return {reader: viewport.readerScroll}
}

export function createChatScrollSlot(): Pick<PaneContextValue, 'chatScroll' | 'showChatScroll'> {
  const [shown, setShown] = createStore<{scrolls: Accessor<TitleBarScroll>[]}>({scrolls: []})
  return {
    chatScroll: () => shown.scrolls.at(-1)?.(),
    showChatScroll: (scroll) => {
      const entry = () => scroll
      setShown('scrolls', (list) => [...list, entry])
      onCleanup(() => setShown('scrolls', (list) => list.filter((other) => other !== entry)))
    },
  }
}

export const PaneContext = createContext<PaneContextValue>()

export function usePane(): PaneContextValue {
  const value = useContext(PaneContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook: 'usePane', provider: 'a panel session route'})
  return value
}
