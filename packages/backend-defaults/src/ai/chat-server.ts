import type {EvlogError} from 'evlog'
import {z} from 'zod'
import {
  convertMessagesToModelMessages,
  defineChatMiddleware,
  EventType,
  isToolResultOutcome,
  requestRunCancel,
  RUN_CANCEL_REASON,
  sandboxStatusActivity,
  StreamProcessor,
  type SystemPrompt,
  uiMessageToModelMessages,
  untilFinishReason,
  withTanstackMetadata,
  type ChatMiddleware,
  type DebugConfig,
  type MetadataStore,
  type RunRecord,
  type RunStore,
  type TokenUsage,
  type ToolCall,
  type ToolResultOutcome,
} from '@tanstack/ai'
import {chat} from '@tanstack/ai-effect'
import {aborted} from '../engine/lib/aborted.js'
import {defineLock, InMemoryLockStore, withLocks} from '@tanstack/ai/locks'
import {otelMiddleware, type OtelSpanInfo} from '@tanstack/ai/middlewares/otel'
import {getPendingTurn} from '@tanstack/ai/adapter-internals'
import {
  defineAIPersistence,
  reconstructChat,
  withPersistence,
  type ActivityStore,
  type MessageStore,
} from '@tanstack/ai-persistence'
import {
  defineSandbox,
  defineSandboxPolicy,
  provideToolBridgeProvisioner,
  ToolBridgeProvisionerCapability,
  withSandbox,
  isSandboxToolCall,
} from '@tanstack/ai-sandbox'
import * as SessionMessage from '@conciv/protocol/schema/session-message'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {makeTextAdapter, type TextAdapter} from '@conciv/harness/adapters'
import {
  isRunPhaseTerminal,
  runLifecycleEvent,
  type ChatEvent,
  type RunLifecycle,
  type RunPhase,
  ChatEventType,
} from '@conciv/types/chat-event-types'
import {type ChatMessage, type ModelMessage, CompactionMetadataSchema} from '@conciv/types/chat-message-types'
import type {ChatTool} from '@conciv/types/chat-tool-types'
import {askingToolProvisioner, type AskPermission} from './tool-bridge-server.js'
import {executeOutcomes, withoutUnansweredOutsideCalls, type PendingCalls} from './execute-outcomes.js'
import {codeModeTools, readSecretRefusal, stoppedWith, tracedDriver} from './code-mode.js'
import {catalogError, causeFrom, engineErrors, aiErrors} from '@conciv/errors'
import type {CodeDriver} from './quickjs-thread.js'
import {
  createDelivery,
  runError,
  streamFailure,
  withdrawnMessage,
  type ChatDelivery,
  type Turn,
  type TurnStart,
  type TurnTail,
} from './delivery.js'
import {guardedAdapter} from './run-guard.js'
import {GROUP_EXIT_TIMEOUT_MS, localSandbox} from '@conciv/harness/local-sandbox'
import {answeredAdapter, answeredMetadata, hookedRequest, type RequestHook} from './model-request.js'
import {Cause, Stream, Deferred, Effect, Result, Scope, RcMap, Semaphore} from 'effect'
import type {EngineRuntime} from '../engine/lib/logging.js'
import {cloneDeepWith, isPlainObject, keyBy, takeWhile} from 'es-toolkit'
import {inSpan, streamInSpan, type SpanAttributes, type Tracer} from './spans.js'
import type {CodeModeJob, CodeModeWait} from '../code-mode-job.js'

import {SessionId} from '@conciv/types/chat-types'
import {Log} from '@internal/log'

const COMPACTION: z.infer<typeof CompactionMetadataSchema> = {conciv: {compaction: true}}

const RunTagSchema = z.object({tanstack: z.object({run: z.object({id: z.string()})})})

const ConcivBagSchema = z.object({conciv: z.record(z.string(), z.unknown())})

function compactionStamp(messages: ChatStores['messages'], runtime: EngineRuntime) {
  return defineChatMiddleware({
    name: 'conciv-compaction-stamp',
    onChunk: (_ctx, chunk) => {
      if (
        chunk.type !== ChatEventType.TEXT_MESSAGE_START &&
        chunk.type !== ChatEventType.REASONING_MESSAGE_START &&
        chunk.type !== ChatEventType.RUN_FINISHED
      ) {
        return undefined
      }
      return {...chunk, metadata: stamped(chunk.metadata)}
    },
    onFinish: (ctx) =>
      runtime.runInCurrentUnit(
        Effect.gen(function* () {
          const stored = yield* messages.wholeThread(ctx.threadId)
          if (!stored.some((message) => ranIn(message, ctx.runId))) return
          yield* messages.persistThread(
            ctx.threadId,
            stored.map((message) =>
              ranIn(message, ctx.runId) ? {...message, metadata: stamped(message.metadata)} : message,
            ),
          )
        }),
      ),
  })
}

function withoutSandboxStatus() {
  return defineChatMiddleware({
    name: 'conciv-without-sandbox-status',
    onChunk: (_ctx, chunk) =>
      (chunk.type === EventType.ACTIVITY_SNAPSHOT || chunk.type === EventType.ACTIVITY_DELTA) &&
      chunk.activityType === sandboxStatusActivity.activityType
        ? null
        : undefined,
  })
}

function stamped(metadata: Record<string, unknown> | undefined): Record<string, unknown> {
  const bag = ConcivBagSchema.safeParse(metadata)
  const conciv = bag.success ? bag.data.conciv : {}
  return {...metadata, conciv: {...conciv, ...COMPACTION.conciv}}
}

function ranIn(message: ModelMessage, runId: string): boolean {
  const tag = RunTagSchema.safeParse(message.metadata)
  return message.role === 'assistant' && tag.success && tag.data.tanstack.run.id === runId
}

type RecordedCall = {
  metadata: Record<string, unknown> | undefined
  failed: boolean
  outcome?: ToolResultOutcome
  startedAt?: number
}

type Recorded = Map<string, RecordedCall>

const FailedResultSchema = z.union([
  z.looseObject({state: z.literal('output-error')}),
  z.looseObject({metadata: z.looseObject({tanstack: z.looseObject({state: z.literal('output-error')})})}),
])

const MetadataSchema = z.record(z.string(), z.unknown()).catch({})

const OutcomeSchema = z.looseObject({
  metadata: z.looseObject({
    tanstack: z.looseObject({toolResultOutcome: z.custom<ToolResultOutcome>(isToolResultOutcome)}),
  }),
})

function readOutcome(chunk: unknown): ToolResultOutcome | undefined {
  return OutcomeSchema.safeParse(chunk).data?.metadata.tanstack.toolResultOutcome
}

function recordToolResult(recorded: Recorded, chunk: Extract<ChatEvent, {type: 'TOOL_CALL_RESULT'}>) {
  const call = recorded.get(chunk.toolCallId)
  const end = Date.now()
  const time = call?.startedAt === undefined ? {end} : {start: call.startedAt, end}
  recorded.set(chunk.toolCallId, {
    metadata: {...call?.metadata, time},
    failed: FailedResultSchema.safeParse(chunk).success,
    outcome: readOutcome(chunk),
    startedAt: call?.startedAt,
  })
  return {...chunk, metadata: {...chunk.metadata, time}}
}

function toolHistory(pending: PendingCalls) {
  const recorded: Recorded = new Map()
  const restore = (ctx: {messages: ReadonlyArray<ModelMessage>}) => {
    ctx.messages = ctx.messages.map((message) => restored(message, recorded))
  }
  return defineChatMiddleware({
    name: 'conciv-tool-history',
    onChunk: (ctx, chunk) => {
      if (chunk.type === ChatEventType.TOOL_CALL_START) {
        const startedAt = Date.now()
        const metadata = {...MetadataSchema.parse(chunk.metadata), time: {start: startedAt}}
        if (!isSubagentChunk(chunk)) pending.set(chunk.toolCallId, {start: startedAt})
        recorded.set(chunk.toolCallId, {metadata, failed: false, startedAt})
        return [{...chunk, metadata}]
      }
      if (chunk.type === ChatEventType.TOOL_CALL_END) {
        restore(ctx)
        return
      }
      if (chunk.type !== ChatEventType.TOOL_CALL_RESULT) return
      const result = recordToolResult(recorded, chunk)
      restore(ctx)
      const buffered = pending.get(chunk.toolCallId)
      if (buffered && !isSubagentChunk(chunk)) buffered.result = result
      return [result]
    },
    onIteration: restore,
  })
}

function restored(message: ModelMessage, recorded: Recorded): ModelMessage {
  if (message.role === 'tool') return restoredResult(message, recorded)
  const calls = message.toolCalls ?? []
  const [first] = calls
  if (first === undefined) return message
  const toolCalls = calls.map((call) => withRecordedMetadata(call, recorded))
  if (!calls.every(isSandboxToolCall)) return {...message, toolCalls}
  return {...message, id: message.id ?? `${first.id}-call`, toolCalls}
}

function restoredResult(message: ModelMessage, recorded: Recorded): ModelMessage {
  if (message.toolCallId === undefined) return message
  const call = recorded.get(message.toolCallId)
  const outcome = call?.outcome
  const marked = outcome === undefined ? message : withTanstackMetadata(message, {toolResultOutcome: outcome})
  if (marked.error !== undefined || call?.failed !== true || typeof marked.content !== 'string') return marked
  return {...marked, error: marked.content}
}

function withRecordedMetadata(call: ToolCall, recorded: Recorded): ToolCall {
  const metadata = recorded.get(call.id)?.metadata
  if (metadata === undefined) return call
  return {...call, metadata: {...MetadataSchema.parse(call.metadata), ...metadata}}
}

function requestOptions(options: Record<string, unknown> | undefined): Record<string, unknown> {
  return cloneDeepWith(options ?? {}, (value) => (Array.isArray(value) || isPlainObject(value) ? undefined : value))
}

export type ChatStores = {
  messages: MessageStore & {
    wholeThread: (threadId: string) => Effect.Effect<ModelMessage[], EvlogError>
    persistThread: (threadId: string, messages: ModelMessage[]) => Effect.Effect<void, EvlogError>
    loadMessage: (threadId: string, messageId: string) => Effect.Effect<ModelMessage | null, EvlogError>
  }
  activities: ActivityStore & {
    readRows: (threadId: string) => Effect.Effect<Awaited<ReturnType<ActivityStore['loadActivities']>>, EvlogError>
    writeRows: (
      threadId: string,
      records: Parameters<ActivityStore['saveActivities']>[1],
    ) => Effect.Effect<void, EvlogError>
  }
  runs: Omit<RunStore, 'createOrResume'> &
    Required<Pick<RunStore, 'listByThread' | 'listReclaimable'>> & {
      createOrResume: (input: Parameters<RunStore['createOrResume']>[0] & {model?: string}) => Promise<RunRecord>
      beginRun: (
        input: Parameters<RunStore['createOrResume']>[0] & {model?: string},
      ) => Effect.Effect<RunRecord, EvlogError>
      runsForThread: (threadId: string) => Effect.Effect<RunRecord[], EvlogError>
      activeRun: (threadId: string) => Effect.Effect<RunRecord | null, EvlogError>
      listRunning: () => Effect.Effect<RunRecord[], EvlogError>
      readRun: (runId: string) => Effect.Effect<RunRecord | null, EvlogError>
      updateRun: (...args: Parameters<RunStore['update']>) => Effect.Effect<void, EvlogError>
      known: (runId: string) => Effect.Effect<boolean, EvlogError>
    }
  metadata: MetadataStore & {
    read: (namespace: string, key: string) => Effect.Effect<unknown, EvlogError>
    write: (namespace: string, key: string, value: unknown) => Effect.Effect<void, EvlogError>
  }
}

export type TurnTools = {
  refusing: readonly ChatTool[]
  unavailable: readonly {name: string; error: EvlogError}[]
  codeMode: readonly ChatTool[]
  search: ((input: unknown) => Promise<unknown>) | null
  direct: readonly ChatTool[]
}

export type TurnPlan = {
  adapter: TextAdapter
  launchFailed?: true
  modelOptions?: Record<string, unknown>
  systemPrompts: Effect.Effect<readonly string[], EvlogError>
  context: RequestHook
  tools: Effect.Effect<TurnTools, EvlogError>
  setup: Effect.Effect<void, EvlogError>
  prompt: (message: ModelMessage) => Effect.Effect<ModelMessage, EvlogError>
  expand: (messages: ModelMessage[]) => Effect.Effect<ModelMessage[], EvlogError>
  providerMessages: (messages: ModelMessage[]) => Effect.Effect<ModelMessage[], EvlogError>
  chunk: (chunk: ChatEvent) => Effect.Effect<ChatEvent[], EvlogError>
}

export type TurnHooks = {
  admit: (turn: Turn) => Effect.Effect<void, EvlogError>
  plan: (turn: Turn, signal: AbortSignal) => Effect.Effect<TurnPlan, EvlogError>
  usage: (turn: Turn, usage: TokenUsage) => Effect.Effect<void, EvlogError>
  end: (turn: Turn, run: RunLifecycle) => Effect.Effect<void, EvlogError>
  started: (turn: Turn) => void
}

export type ChatServerConfig = {
  scope: Scope.Scope
  logSettings: import('@internal/log/server').LogSettings.Interface
  stores: ChatStores
  sandbox: {dir: string; groupExitTimeoutMs?: number}
  hooks: TurnHooks
  codeModeResult: (value: unknown) => unknown
  startTimeoutMs: number
  firstOutputTimeoutMs: number
  runtime: EngineRuntime
  driver: CodeDriver | null
  askPermission: AskPermission
  tracer: Tracer | undefined
  ids: Maker
  codeModeJob: CodeModeJob
  codeModeWait: CodeModeWait
}

const ThreadPageSchema = z.discriminatedUnion('truncated', [
  z.object({truncated: z.literal(false)}),
  z.object({truncated: z.literal(true), cursor: z.string()}),
])

type ChatThreadWindow = {limit?: number; before?: string}

export type ChatThread = {
  messages: ChatMessage[]
  activeRun: {runId: string} | null
  lastRun: RunLifecycle | null
  page?: z.infer<typeof ThreadPageSchema>
}

export type CodeDiscovery = {description: string; run: (toolNames: string[]) => Effect.Effect<unknown, EvlogError>}

export type CodeRunner = {
  run: (code: string, emit: CustomEventSink, signal?: AbortSignal) => Effect.Effect<unknown, EvlogError>
  discover: CodeDiscovery | null
}

export type CustomEventSink = (name: string, value: Record<string, unknown>) => void

export type ChatServer = ChatDelivery & {
  stop: (threadId: string, runIds?: readonly string[]) => Effect.Effect<boolean, EvlogError>
  endRuns: (threadId: string) => Effect.Effect<void, EvlogError>
  endAllRuns: () => Effect.Effect<void, EvlogError>
  settled: (threadId: string) => Effect.Effect<void>
  driving: (threadId: string) => boolean
  hydrate: (threadId: string, window?: ChatThreadWindow) => Effect.Effect<ChatThread, EvlogError>
  record: (threadId: string, chunks: readonly ChatEvent[]) => Effect.Effect<void, EvlogError>
  saveActivity: (threadId: string, chunk: ChatEvent) => Effect.Effect<void, EvlogError>
  storeActivity: (threadId: string, chunk: ChatEvent) => Effect.Effect<void, EvlogError>
  codeRunner: (
    codeMode: readonly ChatTool[],
    search: ((input: unknown) => Promise<unknown>) | null,
  ) => CodeRunner | null
}

const PHASE_BY_STATUS: Record<RunRecord['status'], RunPhase> = {
  running: 'running',
  interrupted: 'running',
  completed: 'completed',
  failed: 'failed',
  aborted: 'aborted',
}

function endedPhase(phase: RunPhase, cancelRequested: boolean | undefined): RunPhase {
  return phase === 'completed' && cancelRequested === true ? 'aborted' : phase
}

function buildLifecycle(record: RunRecord): RunLifecycle {
  const stopping = (record.status === 'running' || record.status === 'interrupted') && record.cancelRequested === true
  return {
    runId: record.runId,
    phase: stopping ? 'stopping' : endedPhase(PHASE_BY_STATUS[record.status], record.cancelRequested),
    startedAt: record.startedAt,
    finishedAt: record.finishedAt ?? null,
    serverNow: Date.now(),
    error: record.error?.message ?? null,
  }
}

function recordedEnding(
  {turn, lifecycle, error}: {turn: Turn; lifecycle: RunLifecycle; error: RunRecord['error']},
  tail: TurnTail,
): ChatEvent[] {
  const status = runLifecycleEvent.create(lifecycle)
  if (lifecycle.phase === 'failed') {
    return [
      status,
      tail.error ?? {
        type: EventType.RUN_ERROR,
        message: error?.message ?? 'The chat run failed',
        code: error?.code,
        timestamp: Date.now(),
      },
    ]
  }
  if (tail.error !== undefined) return [tail.error]
  if (lifecycle.phase === 'aborted') return [status]
  return [
    status,
    tail.finish ?? {
      type: EventType.RUN_FINISHED,
      threadId: turn.threadId,
      runId: turn.runId,
      finishReason: 'stop',
      timestamp: Date.now(),
    },
  ]
}

function failedPlan(error: unknown): TurnPlan {
  const message = error instanceof Error ? error.message : String(error)
  return {
    launchFailed: true,
    adapter: makeTextAdapter('failed-launch', async function* () {
      yield {type: EventType.RUN_ERROR, message, timestamp: Date.now()}
    }),
    systemPrompts: Effect.succeed([]),
    context: Effect.succeed,
    tools: Effect.succeed({codeMode: [], search: null, direct: [], refusing: [], unavailable: []}),
    setup: Effect.void,
    prompt: Effect.succeed,
    expand: Effect.succeed,
    providerMessages: Effect.succeed,
    chunk: (chunk) => Effect.succeed([chunk]),
  }
}

function turnAttributes(turn: Turn): SpanAttributes {
  return {'conciv.session.id': turn.threadId, 'conciv.run.id': turn.runId, 'conciv.turn.kind': turn.kind}
}

function chatAttributes(info: OtelSpanInfo): SpanAttributes {
  if (info.kind === 'generation') return {}
  return {
    'conciv.session.id': info.ctx.threadId ?? '',
    'conciv.run.id': info.ctx.runId ?? '',
    'conciv.harness.id': info.ctx.provider,
  }
}

function withLastUser(messages: ModelMessage[], user: ModelMessage | undefined): ModelMessage[] {
  const index = messages.findLastIndex((message) => message.role === 'user')
  if (index === -1 || user === undefined) return messages
  return [...messages.slice(0, index), user, ...messages.slice(index + 1)]
}

type OfferedTools = {tools: ChatTool[]; preface: string | null}

function buildDiscovery(tool: ChatTool | null): CodeDiscovery | null {
  const execute = tool?.execute
  if (tool === null || !execute) return null
  return {
    description: tool.description,
    run: (toolNames) =>
      Effect.tryPromise({
        try: async () => execute({toolNames}),
        catch: (cause) => catalogError(cause) ?? engineErrors.TOOL_LIST_FAILED(causeFrom(cause)),
      }),
  }
}

const ReconstructedSchema = z.object({
  messages: z.array(z.custom<ChatMessage>((value) => typeof value === 'object' && value !== null)),
  activeRun: z.object({runId: z.string()}).nullable(),
  page: ThreadPageSchema.optional(),
})

function threadUrl(threadId: string, window: ChatThreadWindow): URL {
  const url = new URL('http://conciv.local/chat')
  url.searchParams.set('threadId', threadId)
  if (window.limit !== undefined) url.searchParams.set('limit', String(window.limit))
  if (window.before !== undefined) url.searchParams.set('before', window.before)
  return url
}

const sweepAbandonedRuns = Effect.fn('ChatServer.sweepAbandonedRuns')(function* (
  runs: ChatStores['runs'],
  hooks: TurnHooks,
) {
  const now = Date.now()
  for (const record of yield* runs.listRunning()) {
    yield* runs.updateRun(record.runId, {status: 'aborted', finishedAt: now})
    const turn: Turn = {threadId: record.threadId, runId: record.runId, kind: 'chat', delivered: [], browserTabId: null}
    yield* hooks.end(turn, buildLifecycle({...record, status: 'aborted', finishedAt: now}))
  }
})

type LiveRun = {
  lifetime: Scope.Scope
  threadId: string
  controller: AbortController
  ending: AbortController
  settled: Deferred.Deferred<void>
  stopping: boolean
  tail: TurnTail
}

function cancelledOnly(entry: LiveRun, cause: Cause.Cause<unknown>): boolean {
  return entry.controller.signal.reason === RUN_CANCEL_REASON && Cause.hasInterruptsOnly(cause)
}

type RunMessages = {full: ModelMessage[]}

function isSubagentChunk(chunk: ChatEvent): boolean {
  return 'subagentRunId' in chunk && chunk.subagentRunId !== undefined
}

function followRun(processor: StreamProcessor, chunk: ChatEvent): void {
  if (isSubagentChunk(chunk) || chunk.type === EventType.MESSAGES_SNAPSHOT) return
  processor.processChunk(chunk)
}

const PART_ENDS: readonly string[] = [
  EventType.TEXT_MESSAGE_END,
  EventType.TOOL_CALL_END,
  EventType.TOOL_CALL_RESULT,
  EventType.REASONING_MESSAGE_END,
]

function countParts(processor: StreamProcessor): number {
  return processor.getMessages().reduce((count, message) => count + message.parts.length, 0)
}

function withParentMessage(chunk: ChatEvent, messageId: string | null): ChatEvent {
  if (chunk.type !== EventType.TOOL_CALL_START || isSubagentChunk(chunk)) return chunk
  if (chunk.parentMessageId || messageId === null) return chunk
  return {...chunk, parentMessageId: messageId}
}

function savedBefore(processor: StreamProcessor): (stored: readonly ModelMessage[]) => ReadonlySet<string> {
  const own = new Set(processor.getMessages().map((message) => message.id))
  return (stored) =>
    new Set(
      stored
        .filter((message) => message.role === 'assistant' && (message.id === undefined || !own.has(message.id)))
        .flatMap((message) => (message.toolCalls ?? []).map((call) => call.id)),
    )
}

const INTERRUPTED = 'Tool execution interrupted'

function finishPending(entry: LiveRun, stopped: {processor: StreamProcessor; cancelled: boolean; ids: Maker}) {
  const end = Date.now()
  for (const [toolCallId, call] of entry.tail.pending) {
    call.result ??= {
      type: ChatEventType.TOOL_CALL_RESULT,
      messageId: SessionMessage.Id.create(stopped.ids),
      toolCallId,
      content: JSON.stringify({error: INTERRUPTED}),
      timestamp: end,
      metadata: {
        time: {start: call.start, end},
        tanstack: {state: 'output-error', ...(stopped.cancelled && {toolResultOutcome: 'cancelled'})},
      },
    }
    followRun(stopped.processor, call.result)
  }
}

function endCallTime(message: ModelMessage, pending: PendingCalls): ModelMessage {
  if (!message.toolCalls?.some((call) => pending.has(call.id))) return message
  return {
    ...message,
    toolCalls: message.toolCalls.map((call) => {
      const time = pending.get(call.id)?.result?.metadata?.time
      return time === undefined ? call : {...call, metadata: {...MetadataSchema.parse(call.metadata), time}}
    }),
  }
}

type ShownReply = {
  messages: ChatStores['messages']
  threadId: string
  processor: StreamProcessor
  finish?: (message: ModelMessage) => ModelMessage
  unshown?: readonly ModelMessage[]
  pending?: PendingCalls
  alreadySaved?: (stored: readonly ModelMessage[]) => ReadonlySet<string>
}

const saveStoppedTurn = Effect.fn('ChatServer.saveStoppedTurn')(function* (
  turn: Turn,
  reply: ShownReply & {ids: Maker},
) {
  yield* Effect.annotateCurrentSpan(turnAttributes(turn))
  const stopped = (message: ModelMessage) => withTanstackMetadata(message, {stopReason: 'aborted'})
  yield* saveShown({
    ...reply,
    finish: stopped,
    unshown: [stopped({role: 'assistant', content: null, id: SessionMessage.Id.create(reply.ids)})],
  })
})

function lastToolResults(thread: ModelMessage[]): ModelMessage[] {
  return thread.filter(
    (message, index) =>
      message.role !== 'tool' ||
      thread.findLastIndex((later) => later.role === 'tool' && later.toolCallId === message.toolCallId) === index,
  )
}

const saveShown = Effect.fn('ChatServer.saveShown')(function* ({
  messages,
  threadId,
  processor,
  finish = (message) => message,
  unshown = [],
  pending,
  alreadySaved = savedBefore(processor),
}: ShownReply) {
  const stored = yield* messages.wholeThread(threadId)
  const saved = alreadySaved(stored)
  const shown = processor
    .getMessages()
    .filter((message) => message.role === 'assistant')
    .map((message) => ({
      ...message,
      parts: message.parts.filter((part) => {
        if (part.type === 'tool-call') return !saved.has(part.id)
        if (part.type === 'tool-result') return pending?.has(part.toolCallId) || !saved.has(part.toolCallId)
        return true
      }),
    }))
    .filter((message) => message.parts.length > 0)
    .flatMap(uiMessageToModelMessages)
    .map(finish)
  const saving = shown.length > 0 ? shown : unshown
  if (saving.length === 0) return
  const replaced = new Set(saving.flatMap((message) => (message.id === undefined ? [] : [message.id])))
  const kept = stored.filter((message) => message.id === undefined || !replaced.has(message.id))
  const thread = lastToolResults([...kept, ...saving])
  yield* messages.persistThread(threadId, pending ? thread.map((message) => endCallTime(message, pending)) : thread)
})

function silentCategories(logger: DebugConfig['logger']): DebugConfig {
  return {
    logger,
    errors: true,
    provider: false,
    output: false,
    middleware: false,
    tools: false,
    agentLoop: false,
    config: false,
    request: false,
    sandbox: false,
  }
}

export const createChatServer = Effect.fn('ChatServer.create')(function* (
  config: ChatServerConfig,
): Effect.fn.Return<ChatServer, EvlogError> {
  const {stores, hooks} = config
  const persistence = defineAIPersistence({stores})
  const processLocks = new InMemoryLockStore()
  const locks = defineLock({withLock: (key, work) => processLocks.withLock(key, work)})
  const writers = yield* RcMap.make({lookup: (_threadId: string) => Semaphore.make(1)}).pipe(
    Scope.provide(config.scope),
  )
  const savingShown = <A, E>(threadId: string, write: Effect.Effect<A, E>) =>
    Effect.scoped(RcMap.get(writers, threadId).pipe(Effect.flatMap((lock) => lock.withPermit(write))))
  const live = new Map<string, LiveRun>()
  const debug = silentCategories({
    debug: () => undefined,
    info: () => undefined,
    warn: (message) => void config.runtime.forkUnit('ai.sdk', Log.warn('[ai] the AI SDK warned', {detail: message})),
    error: (message, meta) =>
      void config.runtime.forkUnit(
        'ai.sdk',
        Log.error('[ai] the AI SDK reported an error', {detail: message, cause: meta?.error}),
      ),
  })
  const sandbox = defineSandbox({
    id: 'conciv',
    provider: localSandbox(config.sandbox),
    policy: defineSandboxPolicy({default: 'ask'}),
    fileEvents: false,
    lifecycle: {reuse: 'thread', destroyOnComplete: false},
  })
  const closeMs = config.sandbox.groupExitTimeoutMs ?? GROUP_EXIT_TIMEOUT_MS
  const driver = config.driver
  const tracer = config.tracer
  yield* sweepAbandonedRuns(stores.runs, hooks)

  const recordLifecycle = Effect.fn('ChatServer.lifecycle')(function* (runId: string) {
    const record = yield* stores.runs.readRun(runId)
    return record === null ? null : buildLifecycle(record)
  })

  const filterLiveRuns = (threadId: string): [string, LiveRun][] =>
    [...live.entries()].filter(([, entry]) => entry.threadId === threadId)

  const olderLiveRuns = (threadId: string, runId: string): [string, LiveRun][] =>
    takeWhile([...live.entries()], ([liveRunId]) => liveRunId !== runId).filter(
      ([, entry]) => entry.threadId === threadId,
    )

  const requestCancel = Effect.fn('ChatServer.requestCancel')(function* (runId: string) {
    return yield* Effect.tryPromise({
      try: () => requestRunCancel(stores.runs, runId),
      catch: (cause) =>
        catalogError(cause) ?? engineErrors.RUN_STOP_FAILED({step: 'stop chat runs', ...causeFrom(cause)}),
    })
  })
  const cancelRuns = Effect.fn('ChatServer.cancelRuns')(function* (threadId: string, runs: [string, LiveRun][]) {
    const results = yield* Effect.forEach(
      runs,
      ([runId, entry]) =>
        Effect.gen(function* () {
          entry.stopping = true
          return yield* requestCancel(runId).pipe(
            Effect.ensuring(
              Effect.sync(() =>
                entry.ending.abort({
                  type: EventType.RUN_FINISHED,
                  threadId,
                  runId,
                  finishReason: 'stop',
                  timestamp: Date.now(),
                }),
              ),
            ),
            Effect.result,
          )
        }),
      {concurrency: 'unbounded'},
    )
    const failures = results.flatMap((result) => (Result.isFailure(result) ? [result.failure] : []))
    if (failures.length > 0)
      return yield* Effect.fail(
        engineErrors.RUN_STOP_FAILED({
          step: 'stop chat runs',
          cause: new AggregateError(failures, `conciv: cancelling the runs of thread ${threadId} failed`),
        }),
      )
  })
  const waitForRuns = (runs: [string, LiveRun][]) =>
    Effect.forEach(runs, ([, entry]) => Deferred.await(entry.settled), {concurrency: 'unbounded', discard: true})
  const settled = Effect.fn('ChatServer.settled')(function* (threadId: string) {
    yield* waitForRuns(filterLiveRuns(threadId))
  })
  const endRuns = Effect.fn('ChatServer.endRuns')(function* (threadId: string) {
    yield* Effect.annotateCurrentSpan({'conciv.session.id': threadId})
    const running = filterLiveRuns(threadId)
    const [cancelled] = yield* Effect.all(
      [
        cancelRuns(threadId, running).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              for (const [, entry] of running) entry.controller.abort(RUN_CANCEL_REASON)
            }),
          ),
          Effect.result,
        ),
        waitForRuns(running),
      ],
      {concurrency: 2},
    )
    if (Result.isFailure(cancelled)) return yield* Effect.fail(cancelled.failure)
  }, Effect.uninterruptible)
  const endOlderRuns = (turn: Turn, entry: LiveRun) =>
    entry.ending.signal.aborted
      ? Promise.resolve()
      : config.runtime.runInCurrentUnit(cancelRuns(turn.threadId, olderLiveRuns(turn.threadId, turn.runId)))
  const stopPreparing = (threadId: string, runIds: readonly string[] | undefined): boolean => {
    const preparing = filterLiveRuns(threadId).filter(([runId]) => runIds === undefined || runIds.includes(runId))
    for (const [, entry] of preparing) entry.controller.abort(RUN_CANCEL_REASON)
    return preparing.length > 0
  }

  function concivTurn({
    turn,
    plan,
    view,
    entry,
    preface,
  }: {
    turn: Turn
    plan: TurnPlan
    view: RunMessages
    entry: LiveRun
    preface: string | null
  }) {
    const prefaces = preface === null ? [] : [preface]
    const prepared: {
      sent: number
      provider: ModelMessage[]
      system: readonly string[]
      prompts: readonly SystemPrompt[]
      parts: number
    } = {
      sent: 0,
      provider: [],
      system: [],
      prompts: [],
      parts: 0,
    }
    const shown = new StreamProcessor()
    const reply = {messages: stores.messages, threadId: turn.threadId, processor: shown}
    const saveSoFar = (finish: (message: ModelMessage) => ModelMessage = (message) => message): Promise<void> =>
      config.runtime
        .runInCurrentUnit(savingShown(turn.threadId, saveShown({...reply, finish})))
        .catch((error: unknown) => {
          config.runtime.logInUnit(
            'chat.turn',
            Log.error('[ai] saving the reply so far of a run failed', {runId: turn.runId, cause: error}),
          )
        })
    const logSettlementFailure = (cause: Cause.Cause<unknown>) =>
      Log.error('[ai] ending a run failed', {runId: turn.runId, cause})
    const settlementFailed = (cause: Cause.Cause<unknown>) => {
      entry.tail.error ??= runError(Cause.squash(cause))
      return logSettlementFailure(cause)
    }
    const settle = recordLifecycle(turn.runId).pipe(
      Effect.tapCause(settlementFailed),
      Effect.flatMap((lifecycle) => {
        if (lifecycle === null) return Effect.void
        return hooks
          .end(turn, lifecycle)
          .pipe(Effect.tapCause(lifecycle.phase === 'aborted' ? logSettlementFailure : settlementFailed))
      }),
      Effect.withSpan('ChatServer.settle', {attributes: turnAttributes(turn)}),
    )
    return defineChatMiddleware({
      name: 'conciv-turn',
      onConfig: async (ctx, current) => {
        if (ctx.phase === 'beforeModel') {
          const request = await config.runtime.runUnit(
            'session.context',
            hookedRequest(
              plan.context,
              {
                system: [...prepared.system],
                messages: [
                  ...prepared.provider,
                  ...withoutUnansweredOutsideCalls(current.messages.slice(prepared.sent)),
                ],
                options: requestOptions(plan.modelOptions),
              },
              entry.controller.signal,
            ),
          )
          return {
            messages: [...ctx.messages],
            providerMessages: request.messages,
            systemPrompts: [...request.system, ...prepared.prompts],
            modelOptions: request.options,
            metadata: answeredMetadata(current.metadata, request.result),
          }
        }
        if (ctx.phase !== 'init') return
        return config.runtime.runInCurrentUnit(
          Effect.gen(function* () {
            yield* plan.setup
            prepared.system = [...(yield* plan.systemPrompts), ...prefaces]
            prepared.prompts = current.systemPrompts
            const systemPrompts = [...prepared.system, ...prepared.prompts]
            const expanded = yield* plan.expand(withoutUnansweredOutsideCalls(current.messages))
            const messages = withLastUser(
              view.full,
              expanded.findLast((message) => message.role === 'user'),
            )
            prepared.sent = messages.length
            prepared.provider = yield* plan.providerMessages(expanded)
            return {
              messages,
              providerMessages: prepared.provider,
              systemPrompts,
            }
          }).pipe(
            Effect.withSpan('ChatServer.prepareContext', {attributes: turnAttributes(turn)}),
            Effect.raceFirst(aborted(entry.controller.signal).pipe(Effect.andThen(Effect.interrupt))),
            Effect.catchCauseIf(
              (cause) => cancelledOnly(entry, cause),
              () => Effect.void,
            ),
          ),
        )
      },
      onChunk: async (ctx, raw) => {
        const chunk = withParentMessage(raw, ctx.currentMessageId)
        followRun(shown, chunk)
        const parts = countParts(shown)
        if (PART_ENDS.includes(chunk.type) || parts !== prepared.parts) {
          prepared.parts = parts
          await saveSoFar()
        }
        const shaped = await config.runtime.runInCurrentUnit(plan.chunk(chunk))
        if (chunk.type === EventType.RUN_STARTED) {
          const lifecycle = await config.runtime.runInCurrentUnit(recordLifecycle(turn.runId))
          if (lifecycle === null) return shaped
          return [...shaped, runLifecycleEvent.create(lifecycle)]
        }
        if (chunk.type === EventType.RUN_ERROR) entry.tail.error = chunk
        return shaped
      },
      onStart: () => {
        if (!entry.controller.signal.aborted) hooks.started(turn)
      },
      onUsage: (_ctx, usage) => config.runtime.runInCurrentUnit(hooks.usage(turn, usage)),
      onFinish: () => config.runtime.runInCurrentUnit(settle),
      onError: async () => {
        await saveSoFar((message) => withTanstackMetadata(message, {stopReason: 'error'}))
        await config.runtime.runInCurrentUnit(settle)
      },
      onAbort: (_ctx, info) =>
        config.runtime.runInCurrentUnit(
          Effect.gen(function* () {
            finishPending(entry, {
              processor: shown,
              cancelled: info.cancelRequested === true && entry.tail.error === undefined,
              ids: config.ids,
            })
            yield* savingShown(
              turn.threadId,
              saveStoppedTurn(turn, {...reply, ids: config.ids, pending: entry.tail.pending}),
            )
          }).pipe(
            Effect.onExit((exit) => {
              if (exit._tag === 'Failure') entry.tail.error = runError(Cause.squash(exit.cause))
              const error = entry.tail.error
              if (error === undefined) return Effect.void
              return stores.runs.updateRun(turn.runId, {
                status: 'failed',
                finishedAt: Date.now(),
                error: {message: error.message, code: error.code},
              })
            }),
            Effect.tapCause(settlementFailed),
            Effect.onExit(() => settle),
          ),
        ),
    })
  }

  const promptedMessages = Effect.fn('ChatServer.prompt')(function* (
    {turn: {threadId}, messages}: TurnStart,
    plan: TurnPlan,
  ) {
    const index = messages.findLastIndex((message) => message.role === 'user')
    const lastUser = messages[index]
    if (lastUser?.id === undefined) return messages
    const messageId = lastUser.id
    const stored = yield* stores.messages.loadMessage(threadId, messageId)
    if (stored !== null) return messages.with(index, stored)
    const [converted] = convertMessagesToModelMessages([lastUser])
    if (converted === undefined) return messages
    const prompted = yield* plan.prompt(converted)
    if (prompted === converted) return messages
    return messages.with(index, prompted)
  })

  const offeredTools = Effect.fn('ChatServer.offeredTools')(function* (
    {turn, controller: {signal}}: TurnStart,
    plan: TurnPlan,
  ) {
    const tools = yield* plan.tools
    const first = tools.unavailable[0]
    if (first)
      yield* Log.error('Some tools are unavailable for this turn', {
        runId: turn.runId,
        count: tools.unavailable.length,
        tool: first.name,
        cause: first.error,
      })
    const coded =
      driver === null
        ? null
        : codeModeTools({
            driver: stoppedWith(tracedDriver(driver, tracer), signal, config.runtime),
            tools: [...tools.codeMode, ...tools.refusing],
            search: tools.search,
            shapeResult: config.codeModeResult,
            debug,
            tracer,
            ids: config.ids,
            job: {
              run: config.codeModeJob,
              wait: config.codeModeWait,
              sessionID: SessionId.parse(turn.threadId),
              browserTabId: turn.browserTabId,
            },
          })
    return {
      tools: [...(coded?.tools ?? []), ...tools.direct],
      preface: coded?.preface ?? null,
    }
  })

  function releaseRun(runId: string, entry: LiveRun) {
    if (live.get(runId) !== entry) return
    live.delete(runId)
    Deferred.doneUnsafe(entry.settled, Effect.void)
  }

  function run(start: TurnStart) {
    const {turn, controller, lifetime, root, context} = start
    const entry: LiveRun = {
      lifetime,
      threadId: turn.threadId,
      controller,
      ending: new AbortController(),
      settled: Deferred.makeUnsafe<void>(),
      stopping: false,
      tail: {pending: new Map(), ending: []},
    }
    const stream = streamInSpan(
      tracer,
      'ChatServer.turn',
      turnAttributes(turn),
      () => Stream.toAsyncIterableWith(admitted(start, entry), context),
      {root},
    )
    live.set(turn.runId, entry)
    return {
      events: stream.events,
      tail: entry.tail,
      release: () => {
        releaseRun(turn.runId, entry)
        stream.end()
      },
    }
  }

  function admitted(start: TurnStart, entry: LiveRun) {
    const {turn, controller} = start
    const startedAt = Date.now()
    return Stream.unwrap(
      Effect.gen(function* () {
        const planned = yield* Effect.result(hooks.plan(turn, controller.signal))
        const plan = planned._tag === 'Failure' ? failedPlan(planned.failure) : planned.success
        yield* hooks.admit(turn)
        const messages = yield* promptedMessages(start, plan)
        const offered = yield* offeredTools(start, plan)
        return started({turn, messages, entry, plan, offered})
      }).pipe(
        Effect.withSpan('ChatServer.prepareTurn', {attributes: turnAttributes(turn)}),
        Effect.raceFirst(aborted(controller.signal).pipe(Effect.andThen(Effect.interrupt))),
        Effect.tap(() =>
          Effect.addFinalizer((exit) => {
            if (exit._tag === 'Failure' && !Cause.hasInterruptsOnly(exit.cause)) return Effect.void
            return endWithRecord(turn, entry.tail)
          }),
        ),
        Effect.catchCauseIf(
          (cause) => cancelledOnly(entry, cause),
          () => {
            entry.tail.ending.push(withdrawnMessage(turn.runId, startedAt))
            return Effect.succeed(Stream.empty)
          },
        ),
      ),
    )
  }

  function started({
    turn,
    messages,
    entry,
    plan,
    offered,
  }: {
    turn: Turn
    messages: TurnStart['messages']
    entry: LiveRun
    plan: TurnPlan
    offered: OfferedTools
  }) {
    const {controller} = entry
    const seconds = (ms: number) => Math.round(ms / 1000)
    const failed = (message: string) => entry.ending.abort({type: EventType.RUN_ERROR, message, timestamp: Date.now()})
    const view: RunMessages = {full: []}
    const tracing: ChatMiddleware[] =
      tracer === undefined ? [] : [otelMiddleware({tracer, attributeEnricher: chatAttributes})]
    const stream = chat({
      adapter: guardedAdapter(answeredAdapter(plan.adapter, config.ids), {
        ended: entry.ending.signal,
        stopped: controller.signal,
        startMs: config.startTimeoutMs,
        firstOutputMs: config.firstOutputTimeoutMs,
        closeMs,
        onNotStarted: () => failed(`the agent did not start within ${seconds(config.startTimeoutMs)}s`),
        onSilence: () => failed(`the agent produced no output within ${seconds(config.firstOutputTimeoutMs)}s`),
        stop: () => controller.abort(RUN_CANCEL_REASON),
        runtime: config.runtime,
      }),
      messages,
      threadId: turn.threadId,
      runId: turn.runId,
      tools: offered.tools,
      lazyToolsConfig: {includeDescription: 'first-sentence'},
      retry: {maxRetries: 2},
      agentLoopStrategy: untilFinishReason(['length']),
      modelOptions: plan.modelOptions,
      stream: true,
      debug,
      middleware: [
        withoutSandboxStatus(),
        defineChatMiddleware({
          name: 'conciv-steer',
          setup: (ctx) => {
            const stop = () => ctx.abort(controller.signal.reason === RUN_CANCEL_REASON ? RUN_CANCEL_REASON : undefined)
            if (controller.signal.aborted) stop()
            else controller.signal.addEventListener('abort', stop, {once: true})
            return endOlderRuns(turn, entry)
          },
        }),
        defineChatMiddleware({
          name: 'conciv-image-tools',
          provides: [ToolBridgeProvisionerCapability],
          setup: (ctx) =>
            provideToolBridgeProvisioner(
              ctx,
              askingToolProvisioner(
                (threadId, question, signal) =>
                  config.runtime.runUnit('permission.ask', config.askPermission(threadId, question), {signal}),
                tracer,
                config.runtime,
                entry.lifetime,
              ),
            ),
        }),
        withPersistence(persistence),
        withLocks(locks),
        defineChatMiddleware({
          name: 'conciv-thread-view',
          onConfig: (_ctx, current) => {
            view.full = current.messages
          },
        }),
        executeOutcomes(entry.tail.pending),
        ...(turn.kind === 'compact' ? [compactionStamp(stores.messages, config.runtime)] : []),
        defineChatMiddleware({
          name: 'conciv-run-record',
          setup: (ctx) =>
            inSpan(tracer, 'ChatServer.recordRun', turnAttributes(turn), async () => {
              await config.runtime.runInCurrentUnit(
                stores.runs.beginRun({
                  runId: turn.runId,
                  threadId: turn.threadId,
                  startedAt: Date.now(),
                  ...(plan.launchFailed ? {} : {model: plan.adapter.model}),
                }),
              )
              await getPendingTurn(ctx, {optional: true})?.snapshot()
            }),
        }),
        withSandbox(sandbox, {locks}),
        toolHistory(entry.tail.pending),
        concivTurn({turn, plan, view, entry, preface: offered.preface}),
        ...tracing,
      ],
    })
    return stream.pipe(
      Stream.mapError(({cause}) => streamFailure(cause)),
      Stream.catchCauseIf(
        (cause) => cancelledOnly(entry, cause),
        () => Stream.empty,
      ),
      Stream.tapError((cause) => Log.error('[ai] the chat stream failed', {runId: turn.runId, cause})),
    )
  }

  const endWithRecord = Effect.fn('ChatServer.endWithRecord')(function* (turn: Turn, tail: TurnTail) {
    const record = yield* Effect.result(stores.runs.readRun(turn.runId))
    if (Result.isFailure(record)) {
      yield* Log.error('[ai] reading the terminal run record failed', {runId: turn.runId, cause: record.failure})
      tail.ending.push(runError(record.failure))
      return
    }
    if (record.success === null) {
      yield* Log.error('[ai] the chat stream ended without a run record', {runId: turn.runId})
      tail.ending.push(
        tail.error ?? {
          type: EventType.RUN_ERROR,
          message: 'The chat stream ended without a run record',
          timestamp: Date.now(),
        },
      )
      return
    }
    const lifecycle = buildLifecycle(record.success)
    if (isRunPhaseTerminal(lifecycle.phase)) {
      tail.ending = recordedEnding({turn, lifecycle, error: record.success.error}, tail)
      return
    }
    yield* Log.error('[ai] the chat stream ended before a final run status was available', {
      runId: turn.runId,
      phase: lifecycle.phase,
    })
    tail.ending.push({
      type: EventType.RUN_ERROR,
      threadId: turn.threadId,
      runId: turn.runId,
      message: `The chat stream ended before a final status was available. The run was still marked "${lifecycle.phase}".`,
      timestamp: Date.now(),
    })
  })

  const recordActivities = Effect.fn('ChatServer.recordActivities')(function* (
    threadId: string,
    chunks: readonly ChatEvent[],
  ) {
    const snapshots = chunks.filter((chunk) => chunk.type === ChatEventType.ACTIVITY_SNAPSHOT)
    if (snapshots.length === 0) return
    const stored = yield* stores.activities.readRows(threadId)
    const end = (yield* stores.messages.wholeThread(threadId)).length + stored.length
    const latest = keyBy(snapshots, (chunk) => chunk.messageId)
    const kept = stored.map((record) => {
      const chunk = latest[record.id]
      return chunk === undefined ? record : {...record, activityType: chunk.activityType, content: chunk.content}
    })
    const added = Object.values(latest)
      .filter((chunk) => !stored.some((record) => record.id === chunk.messageId))
      .map((chunk, offset) => ({
        id: chunk.messageId,
        activityType: chunk.activityType,
        content: chunk.content,
        index: end + offset,
      }))
    yield* stores.activities.writeRows(threadId, [...kept, ...added])
  })

  const hydrateThread = Effect.fn('ChatServer.hydrate')(function* (threadId: string, window: ChatThreadWindow = {}) {
    yield* Effect.annotateCurrentSpan({'conciv.session.id': threadId})
    const stopping = filterLiveRuns(threadId).filter(([, entry]) => entry.controller.signal.aborted)
    yield* waitForRuns(stopping)
    const failed = (cause: unknown) =>
      catalogError(cause) ?? engineErrors.CHAT_HISTORY_FAILED({step: 'load chat history', ...causeFrom(cause)})
    yield* savingShown(threadId, Effect.void)
    const thread = yield* Effect.tryPromise({
      try: async (signal) => {
        const response = await reconstructChat(persistence, new Request(threadUrl(threadId, window), {signal}))
        return ReconstructedSchema.parse(await response.json())
      },
      catch: failed,
    })
    const latest = (yield* stores.runs.runsForThread(threadId)).at(-1)
    return {...thread, lastRun: latest === undefined ? null : buildLifecycle(latest)}
  })
  const stopRuns = Effect.fn('ChatServer.stop')(function* (threadId: string, runIds?: readonly string[]) {
    yield* Effect.annotateCurrentSpan({'conciv.session.id': threadId})
    const active = yield* stores.runs.activeRun(threadId)
    if (active === null) return stopPreparing(threadId, runIds)
    if (runIds !== undefined && !runIds.includes(active.runId)) return false
    if (active.cancelRequested === true) return false
    const entry = live.get(active.runId)
    if (entry?.stopping === true) return false
    if (entry !== undefined) entry.stopping = true
    yield* requestCancel(active.runId).pipe(
      Effect.ensuring(Effect.sync(() => entry?.controller.abort(RUN_CANCEL_REASON))),
    )
    return true
  }, Effect.uninterruptible)
  return {
    ...(yield* createDelivery({
      closeMs,
      scope: config.scope,
      logSettings: config.logSettings,
      run,
      seenRun: (runId) => (live.has(runId) ? Effect.succeed(true) : stores.runs.known(runId)),
      runtime: config.runtime,
    })),
    stop: stopRuns,
    endRuns,
    endAllRuns: Effect.fn('ChatServer.endAllRuns')(function* () {
      const threadIds = new Set([...live.values()].map((entry) => entry.threadId))
      const ended = yield* Effect.forEach(threadIds, (id) => Effect.result(endRuns(id)), {
        concurrency: 'unbounded',
      })
      const failures: EvlogError[] = ended.flatMap((result) => (Result.isFailure(result) ? [result.failure] : []))
      if (driver !== null) {
        const disposed = yield* Effect.result(driver.close())
        if (Result.isFailure(disposed)) failures.push(disposed.failure)
      }
      if (failures.length > 0)
        return yield* Effect.fail(
          engineErrors.RUN_STOP_FAILED({
            step: 'end live runs and release the code pool',
            cause: new AggregateError(failures, 'conciv: ending the live runs failed'),
          }),
        )
    }, Effect.uninterruptible),
    driving: (threadId) => filterLiveRuns(threadId).length > 0,
    settled,
    hydrate: hydrateThread,
    record: Effect.fn('ChatServer.record')(function* (threadId: string, chunks: readonly ChatEvent[]) {
      yield* Effect.annotateCurrentSpan({'conciv.session.id': threadId, 'conciv.chunk.count': chunks.length})
      const processor = new StreamProcessor()
      for (const chunk of chunks) followRun(processor, chunk)
      yield* settled(threadId)
      yield* savingShown(
        threadId,
        Effect.gen(function* () {
          yield* saveShown({messages: stores.messages, threadId, processor, alreadySaved: () => new Set<string>()})
          yield* recordActivities(threadId, chunks)
        }),
      )
    }),
    saveActivity: Effect.fn('ChatServer.saveActivity')(function* (threadId: string, chunk: ChatEvent) {
      yield* Effect.annotateCurrentSpan({'conciv.session.id': threadId})
      yield* settled(threadId)
      yield* savingShown(threadId, recordActivities(threadId, [chunk]))
    }),
    storeActivity: Effect.fn('ChatServer.storeActivity')(function* (threadId: string, chunk: ChatEvent) {
      yield* Effect.annotateCurrentSpan({'conciv.session.id': threadId})
      yield* savingShown(threadId, recordActivities(threadId, [chunk]))
    }),
    codeRunner: (codeMode, search) => {
      if (driver === null) return null
      const coded = codeModeTools({
        driver: tracedDriver(driver, tracer),
        tools: codeMode,
        search,
        shapeResult: (value) => value,
        debug,
        tracer,
        ids: config.ids,
      })
      if (coded === null) return null
      return {
        run: (code, emit, signal) =>
          coded.runProgram({typescriptCode: code}, {emitCustomEvent: emit, abortSignal: signal}).pipe(
            Effect.flatMap((result) => {
              const refusal = readSecretRefusal(result)
              return refusal === null
                ? Effect.succeed(result)
                : Effect.fail(aiErrors.SECRET_REFUSED({message: refusal}))
            }),
          ),
        discover: buildDiscovery(coded.discover),
      }
    },
  }
})
