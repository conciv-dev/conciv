import {safe} from '@orpc/client'
import {engineErrors} from '@conciv/errors'
import {contractCode} from '@conciv/protocol'
import type {EngineClient} from '../promise/engine-client.js'
import {type ChatSession, createChatSession} from './chat-session.js'
import {chatConnection, type ChatConnectionOptions} from '../promise/chat-connection.js'

export type UseChatSessionOptions = {
  rpc: EngineClient
  sessionId: string
  connection?: ChatConnectionOptions
  onError?: (error: Error) => void
}

export function useChatSession(options: UseChatSessionOptions): ChatSession {
  return createChatSession({
    sessionId: options.sessionId,
    onError: options.onError,
    connect: (session) =>
      chatConnection(options.rpc, options.sessionId, {
        ...options.connection,
        onLifecycle: (lifecycle) => {
          options.connection?.onLifecycle?.(lifecycle)
          session.onLifecycle(lifecycle)
        },
        onHydrated: (hydration) => {
          options.connection?.onHydrated?.(hydration)
          session.onHydrated(hydration)
        },
        onRunError: () => {
          options.connection?.onRunError?.()
          session.onRunError()
        },
        onRunEnded: (runId) => {
          options.connection?.onRunEnded?.(runId)
          session.onRunEnded(runId)
        },
        onLiveAgain: () => {
          options.connection?.onLiveAgain?.()
          session.onLiveAgain()
        },
        onOutsideCall: (call) => {
          options.connection?.onOutsideCall?.(call)
          session.onOutsideCall(call)
        },
        joinsRun: session.joinsRun,
      }),
    stop: (runIds) => options.rpc.chat.stop({sessionId: options.sessionId, runIds}),
    decide: async (approvalId, reply) => {
      const answer = await safe(options.rpc.chat.permissionDecision({sessionId: options.sessionId, approvalId, reply}))
      if (answer.isSuccess) return
      if (answer.definedError?.code === contractCode(engineErrors.UNKNOWN_REQUEST)) return
      throw answer.error
    },
  })
}
