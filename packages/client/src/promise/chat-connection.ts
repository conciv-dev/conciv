import {z} from 'zod'
import type {Log} from 'evlog'
import {type EngineClient} from './engine-client.js'
import {reportFault} from './connection/unreachable.js'
import type {RpcClientContext} from './connection/link.js'
import {type ChatHistoryWindow, type ChatHydration} from '@conciv/protocol'
import {type ChatMessage, type ModelMessage} from '@conciv/types/chat-message-types'
import {CHAT_HISTORY_PAGE_SIZE, ReasoningEffortSchema} from '@conciv/types/chat-types'
import {type ConnectConnectionAdapter, rpcStream, type SubscribeConnectionAdapter} from '@tanstack/ai-client'
import {
  type ChatEvent,
  ChatEventType,
  idleFailedEvent,
  type OutsideCall,
  outsideCallEvent,
  type RunLifecycle,
  runLifecycleEvent,
  sessionRunEvent,
} from '@conciv/types/chat-event-types'

export {rpcStream, StreamReconnectLimitError} from '@tanstack/ai-client'
export type {ConnectConnectionAdapter, QueuedMessage, SubscribeConnectionAdapter} from '@tanstack/ai-client'

export async function* readingValues<T>(readable: ReadableStream<T>): AsyncGenerator<T> {
  const reader = readable.getReader()
  try {
    for (;;) {
      const next = await reader.read()
      if (next.done) return
      yield next.value
    }
  } finally {
    await reader.cancel()
    reader.releaseLock()
  }
}

type RelaySink<T> = {emit: (value: T) => void; fail: (error: unknown) => void}

async function* relayedValues<T>(
  subscribe: (sink: RelaySink<T>) => () => void,
  abortSignal?: AbortSignal,
): AsyncGenerator<T> {
  const held = {stop: () => {}}
  const readable = new ReadableStream<T>({
    start: (controller) => {
      if (abortSignal?.aborted) {
        controller.close()
        return
      }
      const unsubscribe = subscribe({
        emit: (value) => controller.enqueue(value),
        fail: (error) => {
          held.stop()
          controller.error(error)
        },
      })
      const onAbort = () => {
        unsubscribe()
        controller.close()
      }
      held.stop = () => {
        abortSignal?.removeEventListener('abort', onAbort)
        unsubscribe()
      }
      abortSignal?.addEventListener('abort', onAbort, {once: true})
    },
    cancel: () => held.stop(),
  })
  yield* readingValues(readable)
}

export type ChatConnectionOptions = {
  log?: Log
  onLifecycle?: (lifecycle: RunLifecycle) => void
  onHydrated?: (hydration: ChatHydration) => void
  onRunError?: () => void
  onRunEnded?: (runId: string | undefined) => void
  onLiveAgain?: () => void
  onOutsideCall?: (call: OutsideCall) => void
  joinsRun?: (runId: string) => Promise<boolean>
}

export type ChatConnection = SubscribeConnectionAdapter & {
  joinRun: (runId: string, abortSignal?: AbortSignal) => AsyncIterable<ChatEvent>
  hydrate: (threadId: string, window?: ChatHistoryWindow) => Promise<ChatHydration>
  refresh: (before?: string) => Promise<ChatHydration>
  close: () => void
}

type SessionEvents = (abortSignal: AbortSignal, link?: EventsLink) => AsyncIterable<ChatEvent>

type EventsLink = {
  opened: () => Promise<void>
  watching: () => void
  live: () => void
  reconnecting: () => void
  dropped: () => void
}

type LinkState =
  | {phase: 'idle'}
  | {phase: 'opening'; waiting: PromiseWithResolvers<void>}
  | {phase: 'live'}
  | {phase: 'dropped'}

function eventsLink(onLiveAgain: (() => void) | undefined, log: Log | undefined): EventsLink {
  let state: LinkState = {phase: 'idle'}
  const moved = (next: LinkState): LinkState => {
    const before = state
    if (before.phase === 'opening') before.waiting.resolve()
    state = next
    return before
  }
  return {
    opened: () => (state.phase === 'opening' ? state.waiting.promise : Promise.resolve()),
    watching: () => {
      if (state.phase === 'idle') state = {phase: 'opening', waiting: Promise.withResolvers()}
    },
    live: () => {
      if (moved({phase: 'live'}).phase !== 'dropped') return
      try {
        onLiveAgain?.()
      } catch (error) {
        reportFault(log, {message: '[conciv] the reconnect callback failed', action: 'chat', cause: error})
      }
    },
    reconnecting: () => {
      if (state.phase === 'live') state = {phase: 'dropped'}
    },
    dropped: () => {
      moved({phase: 'dropped'})
    },
  }
}

function watchedContext(link: EventsLink | undefined): RpcClientContext {
  if (link === undefined) return {}
  return {
    onRetry: () => {
      link.reconnecting()
      return (reopened) => {
        if (reopened) link.live()
      }
    },
  }
}

type JoinRun = (runId: string, abortSignal?: AbortSignal) => AsyncGenerator<ChatEvent>

type Turns = {adapter: SubscribeConnectionAdapter; joinRun: JoinRun; handovers: EventTarget}

function within(lifetime: AbortSignal, abortSignal: AbortSignal | undefined): AbortSignal {
  return abortSignal === undefined ? lifetime : AbortSignal.any([lifetime, abortSignal])
}

async function* streamed(
  opened: (signal: AbortSignal) => Promise<AsyncIterable<ChatEvent>>,
  signal: AbortSignal,
): AsyncGenerator<ChatEvent> {
  try {
    yield* await opened(signal)
  } catch (error) {
    if (!signal.aborted) throw error
  }
}

const SendPickSchema = z
  .object({model: z.string().optional(), effort: ReasoningEffortSchema.nullable().optional()})
  .default({})

function overRpc(rpc: EngineClient, sessionId: string, lifetime: AbortSignal): Turns {
  const joinRun: JoinRun = (runId, abortSignal) =>
    streamed((signal) => rpc.chat.join({runId}, {signal}), within(lifetime, abortSignal))
  const turns = rpcStream(
    (_messages, data, abortSignal, input) =>
      streamed(
        (signal) =>
          rpc.chat.send(
            {sessionId, runId: input.runId, messages: input.messages, ...SendPickSchema.parse(data)},
            {signal},
          ),
        within(lifetime, abortSignal),
      ),
    {joinRun},
  )
  return {adapter: subscribeOver(turns), joinRun, handovers: new EventTarget()}
}

function subscribeOver(adapter: ConnectConnectionAdapter): SubscribeConnectionAdapter {
  const listeners = new Set<RelaySink<ChatEvent>>()
  return {
    subscribe: (abortSignal) =>
      relayedValues<ChatEvent>((sink) => {
        listeners.add(sink)
        return () => listeners.delete(sink)
      }, abortSignal),
    send: async (messages, data, abortSignal, runContext) => {
      for await (const chunk of adapter.connect(messages, data, abortSignal, runContext)) {
        for (const sink of listeners) sink.emit(chunk)
      }
    },
  }
}

type Source<T> = (abortSignal: AbortSignal) => AsyncIterable<T>

async function pumpInto<T>(
  source: AsyncIterable<T>,
  controller: ReadableStreamDefaultController<T>,
  scope: AbortSignal,
): Promise<void> {
  for await (const value of source) {
    if (scope.aborted) return
    controller.enqueue(value)
  }
}

async function* merged<T>(sources: readonly Source<T>[], abortSignal: AbortSignal | undefined): AsyncGenerator<T> {
  const scope = new AbortController()
  const lifetime = AbortSignal.any(abortSignal ? [abortSignal, scope.signal] : [scope.signal])
  const readable = new ReadableStream<T>({
    start: async (controller) => {
      try {
        await Promise.all(sources.map((source) => pumpInto(source(lifetime), controller, lifetime)))
      } finally {
        scope.abort()
      }
      controller.close()
    },
    cancel: () => scope.abort(),
  })
  yield* readingValues(readable)
}

async function* announcedRuns(
  turns: Turns,
  events: SessionEvents,
  options: ChatConnectionOptions,
  scope: AbortSignal,
  threadId: string,
): AsyncGenerator<ChatEvent> {
  for await (const chunk of events(scope)) {
    if (scope.aborted) return
    const announced = sessionRunEvent.parse(chunk)
    if (announced === null || !(await options.joinsRun?.(announced.runId))) continue
    yield* finishedOnItsLifecycle(turns.joinRun(announced.runId, scope), threadId, announced.runId)
  }
}

async function* finishedOnItsLifecycle(
  joined: AsyncIterable<ChatEvent>,
  threadId: string,
  runId: string,
): AsyncGenerator<ChatEvent> {
  for await (const chunk of joined) {
    yield chunk
    const lifecycle = runLifecycleEvent.parse(chunk)
    if (lifecycle?.runId !== runId || lifecycle.phase !== 'aborted') continue
    yield {type: ChatEventType.RUN_FINISHED, threadId, runId, finishReason: 'stop', timestamp: Date.now()}
    return
  }
}

async function* joinedOrHandedOver(
  turns: Turns,
  runId: string,
  abortSignal: AbortSignal | undefined,
): AsyncGenerator<ChatEvent> {
  const joined = turns.joinRun(runId, abortSignal)
  try {
    const first = await joined.next()
    if (first.done !== true) {
      yield first.value
      yield* joined
      return
    }
    if (abortSignal?.aborted !== true) return
    turns.handovers.dispatchEvent(new CustomEvent(HANDOVER, {detail: runId}))
  } finally {
    await joined.return(undefined)
  }
}

const HANDOVER = 'handover'

function handedOverRunIds(handovers: EventTarget, scope: AbortSignal): AsyncGenerator<string> {
  return relayedValues<string>((sink) => {
    const relay = (event: Event): void => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') sink.emit(event.detail)
    }
    handovers.addEventListener(HANDOVER, relay)
    return () => handovers.removeEventListener(HANDOVER, relay)
  }, scope)
}

async function* handedOverRuns(turns: Turns, scope: AbortSignal, threadId: string): AsyncGenerator<ChatEvent> {
  for await (const runId of handedOverRunIds(turns.handovers, scope)) {
    yield* finishedOnItsLifecycle(turns.joinRun(runId, scope), threadId, runId)
  }
}

function watching(
  turns: Turns,
  events: SessionEvents,
  link: EventsLink,
  options: ChatConnectionOptions,
  abortSignal: AbortSignal | undefined,
  threadId: string,
): AsyncGenerator<ChatEvent> {
  const sources: Source<ChatEvent>[] = [
    (scope) => turns.adapter.subscribe(scope),
    (scope) => events(scope, link),
    (scope) => announcedRuns(turns, events, options, scope, threadId),
    (scope) => handedOverRuns(turns, scope, threadId),
  ]
  return noticing(merged(sources, abortSignal), options)
}

async function* sessionEvents(
  rpc: EngineClient,
  sessionId: string,
  signal: AbortSignal,
  link: EventsLink | undefined,
): AsyncGenerator<ChatEvent> {
  link?.watching()
  try {
    const live = await rpc.chat.events({sessionId}, {signal, context: watchedContext(link)})
    link?.live()
    yield* live
  } catch (error) {
    if (!signal.aborted) throw error
  } finally {
    link?.dropped()
  }
}

function notice(chunk: ChatEvent, options: ChatConnectionOptions): void {
  const lifecycle = runLifecycleEvent.parse(chunk)
  if (lifecycle) options.onLifecycle?.(lifecycle)
  const outside = outsideCallEvent.parse(chunk)
  if (outside) options.onOutsideCall?.(outside)
  if (chunk.type === ChatEventType.RUN_ERROR || idleFailedEvent.parse(chunk) !== null) options.onRunError?.()
  if (chunk.type === ChatEventType.RUN_FINISHED || chunk.type === ChatEventType.RUN_ERROR)
    options.onRunEnded?.(chunk.runId)
}

async function* noticing(source: AsyncIterable<ChatEvent>, options: ChatConnectionOptions): AsyncGenerator<ChatEvent> {
  for await (const chunk of source) {
    notice(chunk, options)
    yield chunk
  }
}

function lastTurn<Message extends {role: string}>(messages: Message[]): Message[] {
  return messages.slice(
    Math.max(
      messages.findLastIndex((message) => message.role === 'user'),
      0,
    ),
  )
}

export function chatConnection(
  rpc: EngineClient,
  sessionId: string,
  options: ChatConnectionOptions = {},
): ChatConnection {
  const lifetime = new AbortController()
  const turns = overRpc(rpc, sessionId, lifetime.signal)
  const link = eventsLink(options.onLiveAgain, options.log)
  const events: SessionEvents = (abortSignal, watched) =>
    sessionEvents(rpc, sessionId, within(lifetime.signal, abortSignal), watched)
  const fetched = async (threadId: string, window: ChatHistoryWindow): Promise<ChatHydration> => {
    const hydration = await rpc.chat.hydrate({...window, sessionId: threadId})
    options.onHydrated?.(hydration)
    return hydration
  }
  const hydrate = async (threadId: string, window: ChatHistoryWindow = {}): Promise<ChatHydration> => {
    if (window.before === undefined) await link.opened()
    return fetched(threadId, window)
  }
  return {
    subscribe: (abortSignal) => watching(turns, events, link, options, within(lifetime.signal, abortSignal), sessionId),
    send: async (messages: Array<ChatMessage> | Array<ModelMessage>, data, abortSignal, runContext) => {
      const {adapter} = turns
      if (messages.every((message) => 'parts' in message)) {
        await adapter.send(lastTurn(messages), data, abortSignal, runContext)
        return
      }
      await adapter.send(messages, data, abortSignal, runContext)
    },
    joinRun: (runId, abortSignal) =>
      noticing(finishedOnItsLifecycle(joinedOrHandedOver(turns, runId, abortSignal), sessionId, runId), options),
    hydrate,
    refresh: (before) =>
      fetched(
        sessionId,
        before === undefined ? {limit: CHAT_HISTORY_PAGE_SIZE} : {limit: CHAT_HISTORY_PAGE_SIZE, before},
      ),
    close: () => lifetime.abort(),
  }
}
