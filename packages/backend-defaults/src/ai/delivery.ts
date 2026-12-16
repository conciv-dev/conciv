import {
  chatParamsFromRequestBody,
  EventType,
  memoryStream,
  toServerSentEventsResponse,
  type DebugConfig,
  type RunFinishedEvent,
} from '@tanstack/ai'
import {InMemoryLockStore} from '@tanstack/ai/locks'
import {withEventMeta} from '@orpc/server'
import {isRunPhaseTerminal, runLifecycleEvent, type ChatEvent, type RunPhase} from '@conciv/types/chat-event-types'
import type {ChatMessage, ModelMessage} from '@conciv/types/chat-message-types'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {z} from 'zod'
import type {EngineRuntime} from '../engine/lib/logging.js'
import {Log} from '@internal/log'
import {promiseInUnit} from '@internal/log/server'

export type Turn =
  | {threadId: string; runId: string; kind: 'chat'; delivered: readonly string[]; browserTabId: BrowserTabId | null}
  | {threadId: string; runId: string; kind: 'compact'; browserTabId: null}

export type ChatJoin = {runId: string; lastEventId?: string}

export type ChatSend = ChatJoin & {
  threadId: string
  messages: readonly unknown[]
  delivered?: readonly string[]
  browserTabId: BrowserTabId | null
}

export type ChatDelivery = {
  send: (request: ChatSend, signal?: AbortSignal) => AsyncGenerator<ChatEvent>
  join: (request: ChatJoin, signal?: AbortSignal) => AsyncGenerator<ChatEvent>
  drive: (turn: Turn, messages: Array<ChatMessage | ModelMessage>) => Promise<void>
}

type DeliveryDeps = {
  run: (
    turn: Turn,
    messages: Array<ChatMessage | ModelMessage>,
    controller: AbortController,
  ) => AsyncIterable<ChatEvent>
  seenRun: (runId: string) => Promise<boolean>
  debug: DebugConfig
  runtime: EngineRuntime
}

const LIVE_BATCH = 1

const FROM_START = '-1'

const IdentifiedMessagesSchema = z.array(z.looseObject({id: z.string().min(1)}))

export function readFinishReason(event: RunFinishedEvent): RunFinishedEvent['finishReason'] {
  return event.finishReason ?? event.metadata?.tanstack?.finishReason
}

export function readTerminalPhase(chunk: ChatEvent): RunPhase | null {
  if (chunk.type === EventType.RUN_ERROR) return 'failed'
  if (chunk.type !== EventType.RUN_FINISHED) return null
  return readFinishReason(chunk) === 'tool_calls' ? null : 'completed'
}

export function endsTheRun(chunk: ChatEvent): boolean {
  if (readTerminalPhase(chunk) !== null) return true
  const lifecycle = runLifecycleEvent.parse(chunk)
  return lifecycle !== null && isRunPhaseTerminal(lifecycle.phase)
}

async function* finishLast(stream: AsyncIterable<ChatEvent>): AsyncGenerator<ChatEvent> {
  const held: ChatEvent[] = []
  try {
    for await (const chunk of stream) {
      if (endsTheRun(chunk)) held.push(chunk)
      else yield chunk
    }
  } finally {
    yield* held
  }
}

export function createDelivery({run, seenRun, debug, runtime}: DeliveryDeps): ChatDelivery {
  const driveTurn = async (turn: Turn, messages: Array<ChatMessage | ModelMessage>): Promise<void> => {
    IdentifiedMessagesSchema.parse(messages)
    const durability = memoryStream({runId: turn.runId})
    const stream = run(turn, messages, new AbortController())
    const response = toServerSentEventsResponse(finishLast(stream), {
      durability: {adapter: durability, batch: LIVE_BATCH},
      debug,
    })
    await response.text()
  }
  const drive = (turn: Turn, messages: Array<ChatMessage | ModelMessage>): Promise<void> =>
    runtime.runOwnUnit(
      'chat.turn',
      promiseInUnit(() => driveTurn(turn, messages)),
      {fields: {sessionId: turn.threadId, runId: turn.runId, kind: turn.kind}},
    )

  const starts = new InMemoryLockStore()

  async function* join({runId, lastEventId}: ChatJoin, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    for await (const {offset, chunk} of memoryStream({runId}).read(lastEventId ?? FROM_START, signal)) {
      yield withEventMeta(chunk, {id: offset})
    }
  }

  async function* send(request: ChatSend, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    const params = await chatParamsFromRequestBody({
      threadId: request.threadId,
      runId: request.runId,
      messages: request.messages,
      tools: [],
      context: [],
    })
    await starts.withLock(params.runId, async () => {
      if (await seenRun(params.runId)) return
      IdentifiedMessagesSchema.parse(params.messages)
      drive(
        {
          threadId: params.threadId,
          runId: params.runId,
          kind: 'chat',
          delivered: request.delivered ?? [],
          browserTabId: request.browserTabId,
        },
        params.messages,
      ).catch((error: unknown) =>
        runtime.forkUnit(
          'chat.send',
          Log.error('[ai] a run failed outside its stream', {runId: params.runId, cause: error}),
        ),
      )
    })
    yield* join(request, signal)
  }

  return {send, join, drive}
}
