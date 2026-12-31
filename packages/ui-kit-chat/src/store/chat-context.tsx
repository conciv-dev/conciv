import {chatKitErrors} from '@conciv/errors'
import {keyArray} from '@solid-primitives/keyed'
import {diffTurns, type Turn} from './grouping.js'
import type {MessageHandoff} from '@conciv/types/chat-types'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {chatBusy, type ChatBusySource} from '@conciv/types/chat-busy'
import type {ComposerDraft} from '../primitives/composer/composer-context.js'
import type {ChatMessage, QueuedMessage, SendContent} from '@conciv/types/chat-message-types'
import {
  type Accessor,
  batch,
  createContext,
  createMemo,
  type JSX,
  onCleanup,
  type ParentProps,
  Show,
  untrack,
  useContext,
} from 'solid-js'

export type ViewState = {
  hovering: string | null
}

export type TurnItem = {key: string; role: Turn['role']; turn: Accessor<Turn>; index: Accessor<number>}

export type Chat = ChatBusySource & {
  handoff?: MessageHandoff
  messages: Accessor<readonly ChatMessage[]>
  error: Accessor<Error | undefined>
  queue: Accessor<readonly QueuedMessage[]>
  cancelQueued: (id: string) => void
  sendMessage: (content: string | SendContent, options?: {whenBusy?: 'interrupt'}) => Promise<void>
  stop: () => void
  reload: () => Promise<void>
}

export type StoppableChat = Chat & {stopping?: Accessor<boolean>}

export type ChatContextValue = Chat & {
  view: ViewState
  setView: SetStoreFunction<ViewState>
  stopping: Accessor<boolean>
  turns: Accessor<readonly TurnItem[]>
  busy: Accessor<boolean>
  draft: Accessor<ComposerDraft>
  updateDraft: (change: (current: ComposerDraft) => ComposerDraft) => void
}

type DraftProps = {draft?: ComposerDraft; onDraftChange?: (draft: ComposerDraft) => void}

type ControlledDraftProps =
  | {draft: ComposerDraft; onDraftChange: (draft: ComposerDraft) => void}
  | {draft?: undefined; onDraftChange?: undefined}

const ChatContext = createContext<ChatContextValue>()

export function ChatProvider(props: ParentProps<{chat: StoppableChat} & ControlledDraftProps>): JSX.Element {
  const liveChat = createMemo(() => props.chat)
  return (
    <Show when={liveChat()} keyed>
      {(chat) => (
        <ChatScope chat={chat} liveChat={liveChat} draft={props.draft} onDraftChange={props.onDraftChange}>
          {props.children}
        </ChatScope>
      )}
    </Show>
  )
}

function ChatScope(
  props: ParentProps<{chat: StoppableChat; liveChat: Accessor<StoppableChat>} & DraftProps>,
): JSX.Element {
  const [view, setView] = createStore<ViewState>({hovering: null})
  const [ownDraft, setOwnDraft] = createStore<ComposerDraft>({draft: '', attachments: [], quote: null, items: []})
  const draft = (): ComposerDraft => props.draft ?? ownDraft
  const writeOwnDraft = (current: ComposerDraft, next: ComposerDraft) => {
    batch(() => {
      if (next.draft !== current.draft) setOwnDraft('draft', next.draft)
      if (!sameElements(current.attachments, next.attachments)) setOwnDraft('attachments', next.attachments)
      if (next.quote !== current.quote) setOwnDraft('quote', next.quote)
      if (!sameElements(current.items, next.items)) setOwnDraft('items', next.items)
    })
  }
  let disposed = false
  onCleanup(() => {
    disposed = true
  })
  const updateDraft = (change: (current: ComposerDraft) => ComposerDraft) => {
    if (disposed || props.liveChat() !== props.chat) return
    const shown = draft()
    const next = change(copyDraft(shown))
    if (sameDraft(shown, next)) return
    if (props.draft) props.onDraftChange?.(copyDraft(next))
    else writeOwnDraft(shown, next)
  }
  const grouped = createMemo<{messages: ReadonlyArray<ChatMessage>; turns: Turn[]}>(
    (prev) => {
      const messages = props.chat.messages()
      return {messages, turns: diffTurns(prev.turns, prev.messages, messages)}
    },
    {messages: [], turns: []},
  )
  const turns = createMemo<readonly TurnItem[]>(
    keyArray(
      () => grouped().turns,
      (turn) => turn.key,
      (turn, index): TurnItem => untrack(() => ({key: turn().key, role: turn().role, turn, index})),
    ),
    [],
    {equals: sameElements},
  )
  const busy = createMemo(() => chatBusy(props.chat))
  const value: ChatContextValue = untrack(() =>
    Object.assign({}, props.chat, {
      view,
      setView,
      stopping: props.chat.stopping ?? ((): boolean => false),
      turns,
      busy,
      draft,
      updateDraft,
    }),
  )
  return <ChatContext.Provider value={value}>{props.children}</ChatContext.Provider>
}

function sameElements<T>(previous: readonly T[], next: readonly T[]): boolean {
  return previous.length === next.length && next.every((item, index) => item === previous[index])
}

function copyDraft(draft: ComposerDraft): ComposerDraft {
  return {draft: draft.draft, attachments: [...draft.attachments], quote: draft.quote, items: [...draft.items]}
}

function sameDraft(current: ComposerDraft, next: ComposerDraft): boolean {
  return (
    current.draft === next.draft &&
    current.quote === next.quote &&
    sameElements(current.attachments, next.attachments) &&
    sameElements(current.items, next.items)
  )
}

export function useChatContext(): ChatContextValue {
  const context = useContext(ChatContext)
  if (!context) throw chatKitErrors.OUTSIDE_PROVIDER({part: 'useChatContext', provider: 'a <ChatProvider>'})
  return context
}

export function useChatContextOptional(): ChatContextValue | undefined {
  return useContext(ChatContext)
}

export function useThread(): {
  readonly isEmpty: boolean
  readonly isRunning: boolean
  readonly isDisabled: boolean
  readonly turns: readonly TurnItem[]
} {
  const chat = useChatContext()
  const turns = chat.turns
  const isRunning = chat.busy
  return {
    get isEmpty() {
      return turns().length === 0
    },
    get isRunning() {
      return isRunning()
    },
    get isDisabled() {
      return isRunning()
    },
    get turns() {
      return turns()
    },
  }
}

export function useComposer(): {
  text: Accessor<string>
  setText: (value: string) => void
  isEmpty: Accessor<boolean>
  canSend: Accessor<boolean>
  canCancel: Accessor<boolean>
  isRunning: Accessor<boolean>
  isStopping: Accessor<boolean>
  send: () => void
  cancel: () => void
} {
  const chat = useChatContext()
  const isRunning = chat.busy
  const text = () => chat.draft().draft
  const setText = (value: string) => chat.updateDraft((current) => ({...current, draft: value}))
  const isEmpty = () => text().trim().length === 0
  const isStopping = createMemo(() => chat.stopping())
  const canSend = () => !isEmpty() && !isStopping()
  const canCancel = () => isRunning() && !isStopping()
  const send = () => {
    if (!canSend()) return
    const content = text().trim()
    setText('')
    void chat.sendMessage(content)
  }
  const cancel = () => chat.stop()
  return {
    text,
    setText,
    isEmpty,
    canSend,
    canCancel,
    isRunning,
    isStopping,
    send,
    cancel,
  }
}
