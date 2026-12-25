import type {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import type {ChatEvent} from '@conciv/types/chat-event-types'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import type {SessionId} from '@conciv/types/chat-types'
import type {ChatHistoryWindow, ChatHydration} from '@conciv/protocol'
import type {UiAnswer} from '@conciv/types/ui-types'

export type SessionStream = {
  publish: (chunk: ChatEvent) => void
  listen: (onChunk: (chunk: ChatEvent) => void) => () => void
  events: (signal: AbortSignal) => AsyncGenerator<ChatEvent>
}

export type SessionAsks = {
  ui: () => Promise<UiAnswer>
}

export type SessionHistory = {
  messages: () => Effect.Effect<ChatMessage[], EvlogError>
  hydrate: (window?: ChatHistoryWindow) => Effect.Effect<ChatHydration, EvlogError>
}

export type SessionRun = {
  stop: (runIds?: readonly string[]) => Effect.Effect<{ok: true; stopped: boolean}, EvlogError>
  compact: () => Effect.Effect<void, EvlogError>
  live: () => Effect.Effect<boolean, EvlogError>
  record: (chunks: readonly ChatEvent[]) => Promise<void>
}

export type SessionScope = {
  readonly id: SessionId
  stream: SessionStream
  asks: SessionAsks
  history: SessionHistory
  run: SessionRun
}

export type CoreRuntime = {
  forSession: (id: SessionId) => SessionScope
}
