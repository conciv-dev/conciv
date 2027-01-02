import {Deferred, Effect} from 'effect'
import {Log} from '@internal/log/effect'
import type {EngineRuntime} from './engine/lib/logging.js'
import {type UiAnswer, UiAnswerValueSchema} from '@conciv/types/ui-types'

const UI_TOOL_NAME = 'conciv_ui'

const UI_CALL_WAIT_MS = 5_000

const UI_ANSWER_WAIT_MS = 120_000

const MCP_PREFIX = /^mcp__.+?__/

type UiWaiter = (callId: string | null) => void

type UiAnswerSlot = Deferred.Deferred<unknown>

type UiThread = {calls: string[]; waiters: UiWaiter[]; answers: Map<string, UiAnswerSlot>}

export type UiChannel = {
  noteToolCall: (threadId: string, toolCallId: string, toolName: string) => void
  answer: (threadId: string, toolCallId: string, value: unknown) => boolean
  wait: (threadId: string) => Effect.Effect<UiAnswer>
  ask: (threadId: string) => Promise<UiAnswer>
}

const UNANSWERED: UiAnswer = {
  answered: false,
  note: 'The user has not answered yet. Continue without the answer; it may arrive as a later message.',
}

export type UiWaits = {callWaitMs?: number | undefined; answerWaitMs?: number | undefined; runtime: EngineRuntime}

export function createUiChannel({
  callWaitMs = UI_CALL_WAIT_MS,
  answerWaitMs = UI_ANSWER_WAIT_MS,
  runtime,
}: UiWaits): UiChannel {
  const threads = new Map<string, UiThread>()
  const ensureThread = (threadId: string): UiThread => {
    const existing = threads.get(threadId)
    if (existing) return existing
    const created: UiThread = {calls: [], waiters: [], answers: new Map()}
    threads.set(threadId, created)
    return created
  }
  const nextCall = Effect.fn('core.approvals.nextCall')(function* (thread: UiThread) {
    const queued = thread.calls.shift()
    if (queued !== undefined) return queued
    return yield* Effect.callback<string | null>((resume) => {
      const waiter: UiWaiter = (callId) => resume(Effect.succeed(callId))
      thread.waiters.push(waiter)
      return Effect.sync(() => {
        const index = thread.waiters.indexOf(waiter)
        if (index !== -1) thread.waiters.splice(index, 1)
      })
    }).pipe(
      Effect.timeoutOrElse({
        duration: callWaitMs,
        orElse: () => Log.debug('The approval call did not arrive before the deadline').pipe(Effect.as(null)),
      }),
    )
  })
  const ask = Effect.fn('core.approvals.ask')(function* (threadId: string): Effect.fn.Return<UiAnswer> {
    const thread = ensureThread(threadId)
    const callId = yield* nextCall(thread)
    if (callId === null) return UNANSWERED
    const slot = thread.answers.get(callId)
    if (slot === undefined) return UNANSWERED
    const value = yield* Deferred.await(slot).pipe(
      Effect.timeoutOrElse({
        duration: answerWaitMs,
        orElse: () => Log.debug('The approval answer did not arrive before the deadline').pipe(Effect.as(null)),
      }),
      Effect.ensuring(Effect.sync(() => thread.answers.delete(callId))),
    )
    const parsed = UiAnswerValueSchema.safeParse(value)
    return parsed.success ? {answered: true, value: parsed.data} : UNANSWERED
  })
  return {
    noteToolCall: (threadId, toolCallId, toolName) => {
      if (toolName.replace(MCP_PREFIX, '') !== UI_TOOL_NAME) return
      const thread = ensureThread(threadId)
      thread.answers.set(toolCallId, Deferred.makeUnsafe<unknown>())
      const waiter = thread.waiters.shift()
      if (waiter) waiter(toolCallId)
      if (!waiter) thread.calls.push(toolCallId)
    },
    answer: (threadId, toolCallId, value) => {
      const slot = threads.get(threadId)?.answers.get(toolCallId)
      if (slot === undefined) return false
      Deferred.doneUnsafe(slot, Effect.succeed(value))
      return true
    },
    wait: ask,
    ask: (threadId) => runtime.runUnit('approvals.wait', ask(threadId)),
  }
}
