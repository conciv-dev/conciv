import type {ChatEvent} from '@conciv/types/chat-event-types'
import type {SessionId} from '@conciv/types/chat-types'

type Listener = (chunk: ChatEvent) => void

type SessionBus = {
  publish: (sessionId: SessionId, chunk: ChatEvent) => void
  listen: (sessionId: SessionId, onChunk: Listener) => () => void
}

function createSessionBus(): SessionBus {
  const listeners = new Map<SessionId, Set<Listener>>()
  const listen = (sessionId: SessionId, onChunk: Listener): (() => void) => {
    const held = listeners.get(sessionId) ?? new Set<Listener>()
    listeners.set(sessionId, held)
    held.add(onChunk)
    return () => {
      held.delete(onChunk)
      if (held.size === 0) listeners.delete(sessionId)
    }
  }
  return {
    publish: (sessionId, chunk) => {
      for (const listener of listeners.get(sessionId) ?? []) listener(chunk)
    },
    listen,
  }
}

export type SessionPrimitives = {
  stream: SessionBus
}

export function makeSessionPrimitives(): SessionPrimitives {
  return {
    stream: createSessionBus(),
  }
}
