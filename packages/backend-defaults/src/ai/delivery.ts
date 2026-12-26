import {
  chatParamsFromRequestBody,
  EventType,
  memoryStream,
  RUN_ACCEPTED_EVENT,
  type RunFinishedEvent,
} from '@tanstack/ai'

import {withEventMeta} from '@orpc/server'
import {contract, contractError} from '@conciv/protocol'
import {runLifecycleEvent, type ChatEvent} from '@conciv/types/chat-event-types'
import type {ChatMessage, ModelMessage} from '@conciv/types/chat-message-types'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {z} from 'zod'
import type {EngineRuntime} from '../engine/lib/logging.js'
import {Log} from '@internal/log'
import {EvlogLogger, inUnit, LogSettings, unit} from '@internal/log/server'
import {Cause, Context, Effect, Fiber, Scope, RcMap, Semaphore, Tracer} from 'effect'
import {catalogError, causeFrom, clientErrors, engineErrors, engineRuntimeErrors} from '@conciv/errors'
import {EvlogError} from 'evlog'
import type {PendingCalls} from './execute-outcomes.js'
import {aborted} from '../engine/lib/aborted.js'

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

type TurnRequest = {
  turn: Turn
  messages: Array<ChatMessage | ModelMessage>
  root: boolean
}

export type TurnStart = TurnRequest & {
  controller: AbortController
  lifetime: Scope.Scope
  context: Context.Context<never>
}

export type TurnTail = {
  pending: PendingCalls
  finish?: RunFinishedEvent
  error?: Extract<ChatEvent, {type: 'RUN_ERROR'}>
  ending: ChatEvent[]
}

type DeliveryDeps = {
  run: (start: TurnStart) => {events: AsyncIterable<ChatEvent>; tail: TurnTail; release: () => void}
  scope: Scope.Scope
  closeMs: number
  logSettings: LogSettings.Interface
  seenRun: (runId: string) => Effect.Effect<boolean, EvlogError>
  runtime: EngineRuntime
}

const FROM_START = '-1'

const IdentifiedMessagesSchema = z.array(z.looseObject({id: z.string().min(1)}))

const withdrawal = Symbol('conciv.messageWithdrawn')

export function withdrawnMessage(runId: string, startedAt: number): ChatEvent {
  const now = Date.now()
  const event = runLifecycleEvent.create({
    runId,
    phase: 'aborted',
    startedAt,
    finishedAt: now,
    serverNow: now,
    error: null,
  })
  return Object.defineProperty(event, withdrawal, {value: true})
}

export function readFinishReason(event: RunFinishedEvent): RunFinishedEvent['finishReason'] {
  return event.finishReason ?? event.metadata?.tanstack?.finishReason
}

function drainFailure(cause: unknown) {
  return catalogError(cause) ?? engineRuntimeErrors.TURN_DRAIN_FAILED(causeFrom(cause))
}

export function streamFailure(cause: unknown) {
  const known = catalogError(cause)
  if (known) return known
  if (cause instanceof Error && 'code' in cause && typeof cause.code === 'string' && cause.code) {
    return new EvlogError({message: cause.message, code: cause.code, cause})
  }
  return drainFailure(cause)
}

export function runError(cause: unknown): Extract<ChatEvent, {type: 'RUN_ERROR'}> {
  const error = drainFailure(cause)
  return {type: EventType.RUN_ERROR, message: error.message, code: error.code, timestamp: Date.now()}
}

function replayTail(tail: TurnTail, failure: Cause.Cause<unknown> | null): ChatEvent[] {
  const results = [...tail.pending.values()].flatMap(({result}) => result ?? [])
  if (failure !== null && !Cause.hasInterruptsOnly(failure)) {
    return [...results, runError(Cause.squash(failure))]
  }
  if (tail.ending.length > 0) return [...results, ...tail.ending]
  return [...results, tail.error ?? runError(new Error('The chat iterator closed without a final status'))]
}

export const createDelivery = Effect.fn('ChatServer.delivery')(function* ({
  run,
  seenRun,
  runtime,
  scope,
  closeMs,
  logSettings,
}: DeliveryDeps): Effect.fn.Return<ChatDelivery> {
  const driveTurn = Effect.fn('ChatServer.drive')(function* (request: TurnRequest) {
    const {turn, messages} = request
    const {runId} = turn
    const logger = yield* Effect.serviceOption(EvlogLogger)
    const controller = new AbortController()
    const lifetime = yield* Effect.scope
    const context = Context.omit(Tracer.ParentSpan)(yield* Effect.context())
    const active = yield* Effect.acquireRelease(
      Effect.try({
        try: () => {
          IdentifiedMessagesSchema.parse(messages)
          const durability = memoryStream({runId})
          return inUnit(logger, () => ({durability, ...run({...request, controller, lifetime, context})}))
        },
        catch: drainFailure,
      }),
      (entry, exit) =>
        Effect.tryPromise({
          try: () => entry.durability.append(replayTail(entry.tail, exit._tag === 'Failure' ? exit.cause : null)),
          catch: drainFailure,
        }).pipe(
          Effect.catch((cause) => Log.error('[ai] recording the turn ending failed', {runId, cause})),
          Effect.ensuring(Effect.promise(() => entry.durability.close())),
          Effect.ensuring(Effect.sync(entry.release)),
        ),
    )
    const iterator = yield* Effect.acquireRelease(
      Effect.sync(() => active.events[Symbol.asyncIterator]()),
      (events, exit) =>
        Effect.gen(function* () {
          if (exit._tag === 'Failure') controller.abort(exit.cause)
          yield* Effect.tryPromise({
            try: async () => inUnit(logger, () => events.return?.()),
            catch: drainFailure,
          }).pipe(
            Effect.timeout(closeMs),
            Effect.withSpan('ChatServer.closeIterator'),
            Effect.catch((cause) => Log.error('[ai] closing the chat iterator failed', {runId, closeMs, cause})),
          )
        }),
    )
    const append = Effect.fnUntraced(function* (chunk: ChatEvent) {
      yield* Effect.tryPromise({try: () => active.durability.append([chunk]), catch: drainFailure})
      if (chunk.type === EventType.TOOL_CALL_RESULT && chunk.subagentRunId === undefined) {
        active.tail.pending.delete(chunk.toolCallId)
      }
    }, Effect.uninterruptible)
    const drain = Effect.gen(function* () {
      yield* append({type: EventType.CUSTOM, name: RUN_ACCEPTED_EVENT, value: {}, timestamp: Date.now()})
      for (;;) {
        const next = yield* Effect.tryPromise({
          try: () => inUnit(logger, () => iterator.next()),
          catch: drainFailure,
        })
        if (next.done) return
        const chunk = next.value
        if (chunk.type === EventType.RUN_FINISHED && readFinishReason(chunk) !== 'tool_calls')
          active.tail.finish = chunk
        else if (chunk.type === EventType.RUN_ERROR) active.tail.error = chunk
        else yield* append(chunk)
      }
    })
    yield* Effect.acquireUseRelease(
      Effect.forkIn(drain, lifetime),
      (fiber) => Effect.raceFirst(Fiber.join(fiber), aborted(controller.signal)),
      (fiber, exit) => {
        if (exit._tag === 'Failure') {
          controller.abort(exit.cause)
          if (!Cause.hasInterruptsOnly(exit.cause)) return Effect.void
        }
        if (!controller.signal.aborted) return Effect.void
        return Fiber.join(fiber).pipe(
          Effect.timeout(closeMs),
          Effect.mapError(drainFailure),
          Effect.withSpan('ChatServer.drainStoppedTurn'),
          Effect.tapError((cause) => Log.error('[ai] draining a stopped turn failed', {runId, closeMs, cause})),
        )
      },
    )
  }, Effect.scoped)
  const deliver = (request: TurnRequest) =>
    driveTurn(request).pipe(
      unit('chat.turn', {
        fields: {sessionId: request.turn.threadId, runId: request.turn.runId, kind: request.turn.kind},
      }),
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
              const replay = yield* Effect.tryPromise({
                try: () => memoryStream({runId: parsed.runId}).snapshot(),
                catch: failed,
              })
              if (replay.length > 0) return
              yield* Effect.try({try: () => IdentifiedMessagesSchema.parse(parsed.messages), catch: failed})
              yield* deliver({
                turn: {
                  threadId: parsed.threadId,
                  runId: parsed.runId,
                  kind: 'chat',
                  delivered: request.delivered ?? [],
                  browserTabId: request.browserTabId,
                },
                messages: parsed.messages,
                root: true,
              }).pipe(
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
    for await (const chunk of join(request, signal)) {
      if (withdrawal in chunk) {
        throw contractError(clientErrors.MESSAGE_WITHDRAWN(), contract.chat.send['~orpc'].errorMap)
      }
      yield chunk
    }
  }

  return {send, join, drive: (turn, messages) => deliver({turn, messages, root: false})}
})
