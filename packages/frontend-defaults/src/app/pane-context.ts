import {createContext, onCleanup, useContext, type Accessor} from 'solid-js'
import {createStore} from 'solid-js/store'
import type {ChatSession} from '@conciv/client'
import type {SessionStatus, ViewportContextValue} from '@conciv/ui-kit-chat'
import {widgetErrors} from '@conciv/errors'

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
  refresh: () => void
  isRefreshing: Accessor<boolean>
  status: Accessor<SessionStatus>
  chatThread: Accessor<ViewportContextValue | undefined>
  showChatThread: (viewport: ViewportContextValue) => void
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

export function createChatThreadSlot(): Pick<PaneContextValue, 'chatThread' | 'showChatThread'> {
  const [shown, setShown] = createStore<{threads: Accessor<ViewportContextValue>[]}>({threads: []})
  return {
    chatThread: () => shown.threads.at(-1)?.(),
    showChatThread: (viewport) => {
      const thread = () => viewport
      setShown('threads', (list) => [...list, thread])
      onCleanup(() => setShown('threads', (list) => list.filter((entry) => entry !== thread)))
    },
  }
}

export const PaneContext = createContext<PaneContextValue>()

export function usePane(): PaneContextValue {
  const value = useContext(PaneContext)
  if (!value) throw widgetErrors.OUTSIDE_PROVIDER({hook: 'usePane', provider: 'a panel session route'})
  return value
}
