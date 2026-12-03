import type {ChatEvent} from '@conciv/types/chat-event-types'
import type {SessionId} from '@conciv/types/chat-types'

const MIRROR_RUN_PREFIX = 'mirror-'

export type OutsideCallStop = {readonly signal: AbortSignal; readonly release: () => void}

export type OutsideCalls = {
  track: (sessionId: SessionId, callId: string, running: () => ChatEvent) => OutsideCallStop
  stop: (sessionId: SessionId, callIds: readonly string[]) => boolean
  running: (sessionId: SessionId) => ChatEvent[]
}

export function mirrorRunId(callId: string): string {
  return `${MIRROR_RUN_PREFIX}${callId}`
}

export function readMirroredCall(runId: string): string | null {
  return runId.startsWith(MIRROR_RUN_PREFIX) ? runId.slice(MIRROR_RUN_PREFIX.length) : null
}

export function makeOutsideCalls(): OutsideCalls {
  const calls = new Map<string, {sessionId: SessionId; stop: AbortController; running: () => ChatEvent}>()
  return {
    track: (sessionId, callId, running) => {
      const stop = new AbortController()
      calls.set(callId, {sessionId, stop, running})
      return {signal: stop.signal, release: () => calls.delete(callId)}
    },
    stop: (sessionId, callIds) =>
      callIds.filter((callId) => {
        const call = calls.get(callId)
        if (call?.sessionId !== sessionId) return false
        call.stop.abort()
        return true
      }).length > 0,
    running: (sessionId) =>
      [...calls.values()].flatMap((call) => (call.sessionId === sessionId ? [call.running()] : [])),
  }
}
