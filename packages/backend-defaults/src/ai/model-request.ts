import {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {waitForAbort} from '../util/process.js'
import {EventType} from '@tanstack/ai'
import {z} from 'zod'
import * as SessionMessage from '@conciv/protocol/schema/session-message'
import type {Maker} from '@conciv/protocol/schema/identifier'
import type {ModelMessage} from '@conciv/types/chat-message-types'
import type {ChatEvent} from '@conciv/types/chat-event-types'
import type {TextAdapter} from '@conciv/harness/adapters'

const RequestResultSchema = z.object({
  summary: z.string(),
  tokens: z
    .object({
      input: z.number(),
      output: z.number(),
      reasoning: z.number(),
      cache: z.object({read: z.number(), write: z.number()}),
    })
    .optional(),
})

export type RequestResult = z.infer<typeof RequestResultSchema>

const AnsweredSchema = z.object({conciv: z.object({answer: RequestResultSchema})})

export type ModelRequest = {
  system: string[]
  messages: ModelMessage[]
  options: Record<string, unknown>
  result?: RequestResult
}

export type RequestHook = (request: ModelRequest) => Effect.Effect<ModelRequest, EvlogError>

export const hookedRequest = Effect.fn('ChatServer.requestContext')(function* (
  hook: RequestHook,
  draft: ModelRequest,
  signal: AbortSignal,
) {
  return yield* Effect.raceFirst(hook(draft), waitForAbort(signal).pipe(Effect.catch(() => Effect.succeed(draft))))
})
export function answeredMetadata(
  metadata: Record<string, unknown> | undefined,
  result: RequestResult | undefined,
): Record<string, unknown> {
  return {...metadata, conciv: result === undefined ? undefined : {answer: result}}
}

async function* answered(
  result: RequestResult,
  run: {threadId: string; runId: string},
  ids: Maker,
): AsyncIterable<ChatEvent> {
  const messageId = SessionMessage.Id.create(ids)
  const tokens = result.tokens
  yield {type: EventType.RUN_STARTED, ...run}
  yield {type: EventType.TEXT_MESSAGE_START, messageId, role: 'assistant'}
  yield {type: EventType.TEXT_MESSAGE_CONTENT, messageId, delta: result.summary}
  yield {type: EventType.TEXT_MESSAGE_END, messageId}
  yield {
    type: EventType.RUN_FINISHED,
    ...run,
    finishReason: 'stop',
    ...(tokens === undefined
      ? {}
      : {
          usage: {
            promptTokens: tokens.input,
            completionTokens: tokens.output,
            totalTokens: tokens.input + tokens.output + tokens.reasoning + tokens.cache.read + tokens.cache.write,
            promptTokensDetails: {cachedTokens: tokens.cache.read, cacheWriteTokens: tokens.cache.write},
            completionTokensDetails: {reasoningTokens: tokens.reasoning},
          },
        }),
  }
}

export function answeredAdapter(adapter: TextAdapter, ids: Maker): TextAdapter {
  const chatStream: TextAdapter['chatStream'] = (options) => {
    const given = AnsweredSchema.safeParse(options.metadata)
    if (!given.success) return adapter.chatStream(options)
    return answered(given.data.conciv.answer, {threadId: options.threadId ?? '', runId: options.runId ?? ''}, ids)
  }
  return new Proxy(adapter, {
    get: (target, key, receiver) => (key === 'chatStream' ? chatStream : Reflect.get(target, key, receiver)),
  })
}
