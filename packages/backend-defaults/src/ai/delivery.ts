import {
  chatParamsFromRequestBody,
  EventType,
  memoryStream,
  toServerSentEventsResponse,
  type DebugConfig,
  type RunFinishedEvent,
} from '@tanstack/ai'

import {withEventMeta} from '@orpc/server'
import {isRunPhaseTerminal, runLifecycleEvent, type ChatEvent, type RunPhase} from '@conciv/types/chat-event-types'
import type {ChatMessage, ModelMessage} from '@conciv/types/chat-message-types'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {z} from 'zod'
import type {EngineRuntime} from '../engine/lib/logging.js'
import {Log} from '@internal/log'
import {EvlogLogger, inUnit, LogSettings, unit} from '@internal/log/server'
import {Context, Effect, Scope, RcMap, Semaphore, Tracer} from 'effect'
import {catalogError, causeFrom, engineErrors, engineRuntimeErrors} from '@conciv/errors'
import type {EvlogError} from 'evlog'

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
  drive: (turn: Turn, messages: Array<ChatMessage | ModelMessage>) => Effect.Effect<void, EvlogError>
}

type DeliveryDeps = {
  run: (
    turn: Turn,
    messages: Array<ChatMessage | ModelMessage>,
    controller: AbortController,
    lifetime: Scope.Scope,
    root: boolean,
    context: Context.Context<never>,
  ) => {events: AsyncIterable<ChatEvent>; release: () => void}
  scope: Scope.Scope
  logSettings: LogSettings.Interface
  seenRun: (runId: string) => Effect.Effect<boolean, EvlogError>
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

export const createDelivery = Effect.fn('ChatServer.delivery')(function* ({
  run,
  seenRun,
  debug,
  runtime,
  scope,
  logSettings,
}: DeliveryDeps): Effect.fn.Return<ChatDelivery> {
  const driveTurn = Effect.fn('ChatServer.drive')(function* (
    turn: Turn,
    messages: Array<ChatMessage | ModelMessage>,
    root: boolean,
  ) {
    const failed = (cause: unknown) => catalogError(cause) ?? engineRuntimeErrors.TURN_DRAIN_FAILED(causeFrom(cause))
    const logger = yield* Effect.serviceOption(EvlogLogger)
    const controller = new AbortController()
    const lifetime = yield* Effect.scope
    const turnContext = Context.omit(Tracer.ParentSpan)(yield* Effect.context())
    const active = yield* Effect.acquireRelease(
      Effect.try({
        try: () => {
          IdentifiedMessagesSchema.parse(messages)
          const durability = memoryStream({runId: turn.runId})
          return inUnit(logger, () => ({durability, ...run(turn, messages, controller, lifetime, root, turnContext)}))
        },
        catch: failed,
      }),
      (entry, exit) =>
        Effect.sync(() => {
          if (exit._tag === 'Failure') controller.abort()
          entry.release()
        }),
    )
    const iterator = yield* Effect.acquireRelease(
      Effect.sync(() => inUnit(logger, () => active.events[Symbol.asyncIterator]())),
      (events, exit) =>
        Effect.promise(async () => {
          if (exit._tag === 'Failure') controller.abort()
          await events.return?.()
        }),
    )
    yield* Effect.tryPromise({
      try: () =>
        inUnit(logger, () =>
          toServerSentEventsResponse(finishLast({[Symbol.asyncIterator]: () => iterator}), {
            durability: {adapter: active.durability, batch: LIVE_BATCH},
            debug,
          }).text(),
        ),
      catch: failed,
    })
  }, Effect.scoped)
  const drive = (turn: Turn, messages: Array<ChatMessage | ModelMessage>, root = false) =>
    driveTurn(turn, messages, root).pipe(
      unit('chat.turn', {fields: {sessionId: turn.threadId, runId: turn.runId, kind: turn.kind}}),
      Effect.provideService(LogSettings.Service, logSettings),
    )

  const starts = yield* RcMap.make({lookup: (_runId: string) => Semaphore.make(1)}).pipe(Scope.provide(scope))

  async function* join({runId, lastEventId}: ChatJoin, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    for await (const {offset, chunk} of memoryStream({runId}).read(lastEventId ?? FROM_START, signal)) {
      yield withEventMeta(chunk, {id: offset})
    }
  }

  async function* send(request: ChatSend, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    await runtime.runInCurrentUnit(
      Effect.scoped(
        Effect.gen(function* () {
          const failed = (cause: unknown) => catalogError(cause) ?? engineErrors.CHAT_REQUEST_FAILED(causeFrom(cause))
          const parsed = yield* Effect.tryPromise({
            try: async () =>
              chatParamsFromRequestBody({
                threadId: request.threadId,
                runId: request.runId,
                messages: request.messages,
                tools: [],
                context: [],
              }),
            catch: failed,
          })
          const lock = yield* RcMap.get(starts, parsed.runId)
          yield* lock.withPermit(
            Effect.gen(function* () {
              if (yield* seenRun(parsed.runId)) return
              yield* Effect.try({try: () => IdentifiedMessagesSchema.parse(parsed.messages), catch: failed})
              yield* drive(
                {
                  threadId: parsed.threadId,
                  runId: parsed.runId,
                  kind: 'chat',
                  delivered: request.delivered ?? [],
                  browserTabId: request.browserTabId,
                },
                parsed.messages,
                true,
              ).pipe(
                Effect.catch((cause) =>
                  Log.error('[ai] a run failed outside its stream', {runId: parsed.runId, cause}),
                ),
                Effect.forkIn(scope, {startImmediately: true}),
              )
            }),
          )
        }),
      ),
      {signal},
    )
    yield* join(request, signal)
  }

  return {send, join, drive}
})
