import type {Effect, Stream} from 'effect'
import type {EvlogError} from 'evlog'
import type {ChatEvent} from '@conciv/types/chat-event-types'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import type {SessionId} from '@conciv/types/chat-types'
import type {ChatHistoryWindow, ChatHydration} from '@conciv/protocol'
import type {UiAnswer} from '@conciv/types/ui-types'

export type SessionStream = {
  publish: (chunk: ChatEvent) => void
  listen: (onChunk: (chunk: ChatEvent) => void) => () => void
  events: () => Stream.Stream<ChatEvent, EvlogError>
}

export type SessionAsks = {
  ui: () => Effect.Effect<UiAnswer>
}

export type SessionHistory = {
  messages: () => Effect.Effect<ChatMessage[], EvlogError>
  hydrate: (window?: ChatHistoryWindow) => Effect.Effect<ChatHydration, EvlogError>
}

export type SessionRun = {
  stop: (runIds?: readonly string[]) => Effect.Effect<{ok: true; stopped: boolean}, EvlogError>
  compact: () => Effect.Effect<void, EvlogError>
  live: () => Effect.Effect<boolean, EvlogError>
  record: (chunks: readonly ChatEvent[]) => Effect.Effect<void, EvlogError>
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
