import {z} from 'zod'
import type {EvlogError} from 'evlog'
import {aiEvent} from './ai-event.js'
import {guardedAdapter} from './run-guard.js'
import {aborted} from '../engine/lib/aborted.js'
import {AIError, chat} from '@tanstack/ai-effect'
import type {CodeDriver} from './quickjs-thread.js'
import type {LogLevel} from '@conciv/types/config-types'
import type {ChatTool} from '@conciv/types/chat-tool-types'
import type {EngineRuntime} from '../engine/lib/logging.js'
import {getPendingTurn} from '@tanstack/ai/adapter-internals'
import type {Maker} from '@conciv/protocol/schema/identifier'
import type {CodeModeJob, CodeModeWait} from '../code-mode-job.js'
import * as SessionMessage from '@conciv/protocol/schema/session-message'
import {cloneDeepWith, isPlainObject, keyBy, takeWhile} from 'es-toolkit'
import {makeTextAdapter, type TextAdapter} from '@conciv/harness/adapters'
import {defineLock, InMemoryLockStore, withLocks} from '@tanstack/ai/locks'
import {aiErrors, catalogError, causeFrom, engineErrors} from '@conciv/errors'
import {otelMiddleware, type OtelSpanInfo} from '@tanstack/ai/middlewares/otel'
import {askingToolProvisioner, type AskPermission} from './tool-bridge-server.js'
import {executeOutcomes, withoutUnansweredOutsideCalls} from './execute-outcomes.js'
import {type ChatDelivery, createDelivery, endsTheRun, type Turn} from './delivery.js'
import {inSpan, type Meter, type SpanAttributes, streamInSpan, type Tracer} from './spans.js'
import {Cause, Deferred, Effect, Exit, RcMap, Ref, Result, Scope, Semaphore, Stream} from 'effect'
import {GROUP_EXIT_TIMEOUT_MS, localSandbox, NATIVE_FILE_WATCH} from '@conciv/harness/local-sandbox'
import {answeredAdapter, answeredMetadata, hookedRequest, type RequestHook} from './model-request.js'
import {codeModeTools, readSecretRefusal, stoppableTool, stoppedWith, tracedDriver} from './code-mode.js'
import {type ChatMessage, CompactionMetadataSchema, type ModelMessage} from '@conciv/types/chat-message-types'
import {
  type ActivityStore,
  defineAIPersistence,
  type MessageStore,
  reconstructChat,
  withPersistence,
} from '@tanstack/ai-persistence'
import {
  defineSandbox,
  defineSandboxPolicy,
  isSandboxToolCall,
  provideToolBridgeProvisioner,
  ToolBridgeProvisionerCapability,
  withSandbox,
} from '@tanstack/ai-sandbox'
import {
  type ChatEvent,
  ChatEventType,
  isRunPhaseTerminal,
  messageReceivedEvent,
  type RunLifecycle,
  runLifecycleEvent,
  type RunPhase,
} from '@conciv/types/chat-event-types'
import {
  type ChatMiddleware,
  type ChatMiddlewareContext,
  convertMessagesToModelMessages,
  type DebugConfig,
  defineChatMiddleware,
  EventType,
  isProviderExecutedToolCall,
  isToolResultOutcome,
  type MetadataStore,
  requestRunCancel,
  RUN_CANCEL_REASON,
  type RunRecord,
  type RunStore,
  sandboxStatusActivity,
  StreamProcessor,
  type SystemPrompt,
  type TokenUsage,
  type ToolCall,
  type ToolResultOutcome,
  uiMessageToModelMessages,
  untilFinishReason,
  withTanstackMetadata,
} from '@tanstack/ai'

import {Log} from '@internal/log/effect'
import {SessionId} from '@conciv/types/chat-types'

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

const FailedSandboxSchema = z.looseObject({
  status: z.literal('failed'),
  provider: z.string(),
  error: z.string().optional(),
})

function withoutSandboxStatus(runtime: EngineRuntime) {
  return defineChatMiddleware({
    name: 'conciv-without-sandbox-status',
    onChunk: (ctx, chunk) => {
      if (chunk.type === EventType.ACTIVITY_DELTA)
        return chunk.activityType === sandboxStatusActivity.activityType ? null : undefined
      if (chunk.type !== EventType.ACTIVITY_SNAPSHOT) return undefined
      if (chunk.activityType !== sandboxStatusActivity.activityType) return undefined
      const failed = FailedSandboxSchema.safeParse(chunk.content).data
      if (failed !== undefined)
        runtime.logInUnit(
          'ai.sandbox',
          Log.error('[ai] the sandbox could not start', {
            runId: ctx.runId,
            threadId: ctx.threadId,
            provider: failed.provider,
            cause: failed.error,
          }),
        )
      return null
    },
  })
}

function agentFileEvents(runtime: EngineRuntime) {
  return defineChatMiddleware({
    name: 'conciv-agent-file-events',
    onChunk: (_ctx, chunk) =>
      chunk.type === EventType.CUSTOM && chunk.name.startsWith('sandbox.file') ? null : undefined,
    sandbox: {
      onFile: (ctx, event) =>
        runtime.runOwnUnit(
          'ai.file',
          Log.info('[ai] a workspace file changed during the run', {
            runId: ctx.runId,
            threadId: ctx.threadId,
            change: event.type,
            path: event.path,
            touchedAt: event.timestamp,
          }),
        ),
    },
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

function toolHistory() {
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
        recorded.set(chunk.toolCallId, {metadata, failed: false, startedAt})
        return [{...chunk, metadata}]
      }
      if (chunk.type === ChatEventType.TOOL_CALL_END) {
        restore(ctx)
        return
      }
      if (chunk.type !== ChatEventType.TOOL_CALL_RESULT) return
      const call = recorded.get(chunk.toolCallId)
      const end = Date.now()
      const time = call?.startedAt === undefined ? {end} : {start: call.startedAt, end}
      recorded.set(chunk.toolCallId, {
        metadata: {...call?.metadata, time},
        failed: FailedResultSchema.safeParse(chunk).success,
        outcome: readOutcome(chunk),
        startedAt: call?.startedAt,
      })
      restore(ctx)
      return [{...chunk, metadata: {...chunk.metadata, time}}]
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
  end: (turn: Turn, run: RunLifecycle, stage?: 'preparing' | 'started') => Effect.Effect<void, EvlogError>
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
  meter: Meter | undefined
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

function originalFailure(error: Error) {
  return error instanceof AIError ? error.cause : error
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
  withdrawn: Deferred.Deferred<boolean>
  stop?: 'withdraw' | 'cancel'
  shown: StreamProcessor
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

function unsavedParts(message: ChatMessage, saved: ReadonlySet<string>): ChatMessage {
  return {
    ...message,
    parts: message.parts.filter((part) => {
      if (part.type === 'tool-call') return !saved.has(part.id)
      if (part.type === 'tool-result') return !saved.has(part.toolCallId)
      return true
    }),
  }
}

const INTERRUPTED = 'Tool execution interrupted'

const saveStoppedTurn = Effect.fn('ChatServer.saveStoppedTurn')(function* (
  messages: ChatStores['messages'],
  {turn, processor, ids, reason}: {turn: Turn; processor: StreamProcessor; ids: Maker; reason: 'aborted' | 'error'},
) {
  yield* Effect.annotateCurrentSpan(turnAttributes(turn))
  const stopped = (message: ModelMessage) => withTanstackMetadata(message, {stopReason: reason})
  yield* saveShown(messages, turn.threadId, processor, stopped, [
    stopped({role: 'assistant', content: null, id: SessionMessage.Id.create(ids)}),
  ])
})

function interruptedChunks(shown: StreamProcessor, {cancelled, ids}: {cancelled: boolean; ids: Maker}): ChatEvent[] {
  const parts = shown.getMessages().flatMap((message) => message.parts)
  const answered = new Set(parts.flatMap((part) => (part.type === 'tool-result' ? [part.toolCallId] : [])))
  return parts.flatMap((part): ChatEvent[] => {
    if (
      part.type !== 'tool-call' ||
      part.output !== undefined ||
      answered.has(part.id) ||
      isProviderExecutedToolCall(part)
    )
      return []
    return [
      {
        type: ChatEventType.TOOL_CALL_RESULT,
        messageId: SessionMessage.Id.create(ids),
        toolCallId: part.id,
        content: JSON.stringify({error: INTERRUPTED}),
        metadata: {
          time: {end: Date.now()},
          tanstack: {state: 'output-error', ...(cancelled && {toolResultOutcome: 'cancelled'})},
        },
      },
    ]
  })
}

function lastToolResults(thread: ModelMessage[]): ModelMessage[] {
  return thread.filter(
    (message, index) =>
      message.role !== 'tool' ||
      thread.findLastIndex((later) => later.role === 'tool' && later.toolCallId === message.toolCallId) === index,
  )
}

const saveShown = Effect.fn('ChatServer.saveShown')(function* (
  messages: ChatStores['messages'],
  threadId: string,
  processor: StreamProcessor,
  finish: (message: ModelMessage) => ModelMessage,
  unshown: readonly ModelMessage[],
  alreadySaved: (stored: readonly ModelMessage[]) => ReadonlySet<string> = savedBefore(processor),
) {
  const stored = yield* messages.wholeThread(threadId)
  const saved = alreadySaved(stored)
  const shown = processor
    .getMessages()
    .filter((message) => message.role === 'assistant')
    .map((message) => unsavedParts(message, saved))
    .filter((message) => message.parts.length > 0)
    .flatMap(uiMessageToModelMessages)
    .map(finish)
  const saving = shown.length > 0 ? shown : unshown
  if (saving.length === 0) return
  const replaced = new Set(saving.flatMap((message) => (message.id === undefined ? [] : [message.id])))
  const kept = stored.filter((message) => message.id === undefined || !replaced.has(message.id))
  yield* messages.persistThread(threadId, lastToolResults([...kept, ...saving]))
})

function debugCategories(logger: DebugConfig['logger'], level: LogLevel): DebugConfig {
  const debugging = level === 'debug' || level === 'trace'
  return {
    logger,
    errors: true,
    provider: level === 'trace',
    output: level === 'trace',
    middleware: false,
    tools: debugging,
    agentLoop: debugging,
    config: debugging,
    request: debugging,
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
  const withdrawals = new WeakSet<ChatEvent>()
  const sdkLogger: DebugConfig['logger'] = {
    debug: (message) =>
      void config.runtime.forkUnit('ai.sdk', Log.debug('[ai] the AI SDK reported', {detail: message})),
    info: (message) => void config.runtime.forkUnit('ai.sdk', Log.info('[ai] the AI SDK noted', {detail: message})),
    warn: (message) => void config.runtime.forkUnit('ai.sdk', Log.warn('[ai] the AI SDK warned', {detail: message})),
    error: (message, meta) =>
      void config.runtime.forkUnit(
        'ai.sdk',
        Log.error('[ai] the AI SDK reported an error', {detail: message, cause: meta?.error}),
      ),
  }
  const debug = () => debugCategories(sdkLogger, config.logSettings.read().level)
  const sandbox = defineSandbox({
    id: 'conciv',
    provider: localSandbox(config.sandbox),
    policy: defineSandboxPolicy({default: 'ask'}),
    fileEvents: NATIVE_FILE_WATCH,
    lifecycle: {reuse: 'thread', destroyOnComplete: false},
  })
  const driver = config.driver
  const tracer = config.tracer
  const meter = config.meter
  yield* sweepAbandonedRuns(stores.runs, hooks)

  const recordLifecycle = Effect.fn('ChatServer.lifecycle')(function* (runId: string) {
    const record = yield* stores.runs.readRun(runId)
    if (record !== null) return buildLifecycle(record)
    yield* Log.error('[ai] the chat run has no stored record', {runId})
    return null
  })

  const terminalLifecycle = Effect.fnUntraced(function* (runId: string) {
    const lifecycle = yield* recordLifecycle(runId)
    if (lifecycle === null)
      return yield* Effect.fail(engineErrors.RUN_WRITE_FAILED({cause: aiErrors.RUN_NOT_STORED({runId})}))
    if (!isRunPhaseTerminal(lifecycle.phase)) {
      yield* Log.error('The chat stream ended before its run settled', {runId, phase: lifecycle.phase})
      return yield* Effect.fail(new Error(`The chat stream ended while the run was ${lifecycle.phase}`))
    }
    return lifecycle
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
          entry.stop ??= 'cancel'
          return yield* requestCancel(runId).pipe(
            Effect.ensuring(Effect.sync(() => entry.controller.abort(RUN_CANCEL_REASON))),
            Effect.result,
          )
        }),
      {concurrency: 'unbounded'},
    )
    yield* waitForRuns(runs)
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
    yield* cancelRuns(threadId, filterLiveRuns(threadId))
  }, Effect.uninterruptible)
  const endOlderRuns = (turn: Turn, entry: LiveRun) =>
    entry.controller.signal.aborted
      ? Promise.resolve()
      : config.runtime.runInCurrentUnit(cancelRuns(turn.threadId, olderLiveRuns(turn.threadId, turn.runId)))
  const stopPreparing = Effect.fnUntraced(function* (threadId: string, runIds: readonly string[] | undefined) {
    const preparing = filterLiveRuns(threadId).filter(
      ([id, entry]) => !entry.stop && !entry.controller.signal.aborted && (!runIds || runIds.includes(id)),
    )
    for (const [, entry] of preparing) {
      entry.stop = Deferred.isDoneUnsafe(entry.withdrawn) ? 'cancel' : 'withdraw'
      entry.controller.abort(RUN_CANCEL_REASON)
    }
    const withdrawn = yield* Effect.forEach(preparing, ([, entry]) => Deferred.await(entry.withdrawn))
    return withdrawn.includes(true)
  })

  function concivTurn(turn: Turn, plan: TurnPlan, view: RunMessages, entry: LiveRun, preface: string | null) {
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
    const {shown} = entry
    const {signal} = entry.controller
    const abort = (ctx: ChatMiddlewareContext) =>
      ctx.abort(signal.reason === RUN_CANCEL_REASON ? RUN_CANCEL_REASON : undefined)
    let pendingToolsFinished = false
    const saveSoFar = (finish: (message: ModelMessage) => ModelMessage = (message) => message): Promise<void> =>
      config.runtime
        .runInCurrentUnit(savingShown(turn.threadId, saveShown(stores.messages, turn.threadId, shown, finish, [])))
        .catch((error: unknown) => {
          config.runtime.logInUnit(
            'chat.turn',
            Log.error('[ai] saving the reply so far of a run failed', {runId: turn.runId, cause: error}),
          )
        })
    return defineChatMiddleware({
      name: 'conciv-turn',
      onConfig: async (ctx, current) => {
        if (ctx.phase === 'beforeModel') {
          pendingToolsFinished = false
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
              signal,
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
            Effect.raceFirst(aborted(signal).pipe(Effect.map(() => abort(ctx)))),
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
        return shaped
      },
      onStart: (ctx) => {
        const stop = () => {
          if (ctx.phase !== 'beforeTools' || pendingToolsFinished) abort(ctx)
        }
        if (signal.aborted) return stop()
        signal.addEventListener('abort', stop, {once: true})
        hooks.started(turn)
      },
      onToolPhaseComplete: (ctx) => {
        pendingToolsFinished = true
        if (signal.aborted) abort(ctx)
      },
      onUsage: (_ctx, usage) => config.runtime.runInCurrentUnit(hooks.usage(turn, usage)),
      onError: () => saveSoFar((message) => withTanstackMetadata(message, {stopReason: 'error'})),
    })
  }

  const promptedMessages = Effect.fn('ChatServer.prompt')(function* (
    threadId: string,
    messages: Array<ChatMessage | ModelMessage>,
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
    turn: Turn,
    plan: TurnPlan,
    signal: AbortSignal,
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
            debug: debug(),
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
    Deferred.doneUnsafe(entry.withdrawn, Effect.succeed(false))
    Deferred.doneUnsafe(entry.settled, Effect.void)
  }

  function run(
    turn: Turn,
    messages: Array<ChatMessage | ModelMessage>,
    controller: AbortController,
    lifetime: Scope.Scope,
    root: boolean,
  ) {
    const entry: LiveRun = {
      lifetime,
      threadId: turn.threadId,
      controller,
      ending: new AbortController(),
      settled: Deferred.makeUnsafe<void>(),
      withdrawn: Deferred.makeUnsafe<boolean>(),
      shown: new StreamProcessor(),
    }
    const result = Deferred.makeUnsafe<void, unknown>()
    const events = admitted(turn, {messages, entry}).pipe(
      Stream.mapError(originalFailure),
      Stream.onExit((exit) => Deferred.done(result, Exit.asVoid(exit))),
    )
    const stream = streamInSpan(
      tracer,
      'ChatServer.turn',
      turnAttributes(turn),
      () => config.runtime.runSyncInCurrentUnit(Stream.toAsyncIterableEffect(events)),
      {root},
    )
    live.set(turn.runId, entry)
    return {
      events: stream.events,
      result: Deferred.await(result),
      release: () => {
        releaseRun(turn.runId, entry)
        stream.end()
      },
    }
  }

  function settle(turn: Turn, {lifecycle, stage}: {lifecycle: RunLifecycle; stage?: 'preparing'}) {
    return hooks.end(turn, lifecycle, stage).pipe(
      Effect.withSpan('ChatServer.settle', {attributes: turnAttributes(turn)}),
      Effect.catchCause((cause) => Log.error('[ai] ending a run failed', {runId: turn.runId, cause})),
    )
  }

  function admitted(turn: Turn, {messages, entry}: {messages: Array<ChatMessage | ModelMessage>; entry: LiveRun}) {
    const {controller} = entry
    const startedAt = Date.now()
    return Stream.unwrap(
      Effect.gen(function* () {
        const planned = yield* Effect.result(hooks.plan(turn, controller.signal))
        const plan = planned._tag === 'Failure' ? failedPlan(planned.failure) : planned.success
        yield* hooks.admit(turn)
        const prompted = yield* promptedMessages(turn.threadId, messages, plan)
        const offered = yield* offeredTools(turn, plan, controller.signal)
        return {prompted, plan, offered}
      }).pipe(
        Effect.withSpan('ChatServer.prepareTurn', {attributes: turnAttributes(turn)}),
        Effect.raceFirst(aborted(controller.signal)),
        Effect.map((prepared) => {
          if (prepared && !controller.signal.aborted) {
            Deferred.doneUnsafe(entry.withdrawn, Effect.succeed(false))
            return started(turn, prepared.prompted, controller, entry, prepared.plan, prepared.offered)
          }
          const {threadId, runId} = turn
          const record = buildLifecycle({threadId, runId, startedAt, finishedAt: Date.now(), status: 'aborted'})
          const event = runLifecycleEvent.create(record)
          if (entry.stop !== 'withdraw')
            return Stream.fromEffect(Effect.as(settle(turn, {lifecycle: record, stage: 'preparing'}), event))
          withdrawals.add(event)
          Deferred.doneUnsafe(entry.withdrawn, Effect.succeed(true))
          return Stream.make(event)
        }),
      ),
    )
  }

  const snapshotTurn = Effect.fn('ChatServer.snapshotTurn')(function* (
    turn: Turn,
    {ctx, messageId}: {ctx: ChatMiddlewareContext; messageId: string | undefined},
  ) {
    yield* Effect.tryPromise({
      try: () => getPendingTurn(ctx).snapshot(),
      catch: (cause) => catalogError(cause) ?? engineErrors.TRANSCRIPT_WRITE_FAILED(causeFrom(cause)),
    })
    if (turn.kind !== 'chat' || !messageId) return
    const receipt = {runId: turn.runId, messageId}
    const stored = yield* stores.messages.loadMessage(turn.threadId, messageId)
    if (stored?.role !== 'user') return yield* Log.warn('The pending turn has no stored user message', receipt)
    ctx.emitCustomEvent(messageReceivedEvent.name, receipt)
    yield* Log.debug('The engine received the user message', receipt)
  })

  function started(
    turn: Turn,
    messages: Array<ChatMessage | ModelMessage>,
    controller: AbortController,
    entry: LiveRun,
    plan: TurnPlan,
    offered: OfferedTools,
  ) {
    const seconds = (ms: number) => Math.round(ms / 1000)
    const failed = (message: string) => entry.ending.abort({type: EventType.RUN_ERROR, message, timestamp: Date.now()})
    const view: RunMessages = {full: []}
    const recorded = Ref.makeUnsafe<RunRecord | undefined>(undefined)
    const tracing: ChatMiddleware[] =
      tracer === undefined
        ? []
        : [otelMiddleware({tracer, attributeEnricher: chatAttributes, ...(meter === undefined ? {} : {meter})})]
    const stream = chat({
      adapter: guardedAdapter(answeredAdapter(plan.adapter, config.ids), {
        ended: entry.ending.signal,
        stopped: controller.signal,
        startMs: config.startTimeoutMs,
        firstOutputMs: config.firstOutputTimeoutMs,
        closeMs: config.sandbox.groupExitTimeoutMs ?? GROUP_EXIT_TIMEOUT_MS,
        onNotStarted: () => failed(`the agent did not start within ${seconds(config.startTimeoutMs)}s`),
        onSilence: () => failed(`the agent produced no output within ${seconds(config.firstOutputTimeoutMs)}s`),
        stop: () => controller.abort(RUN_CANCEL_REASON),
        runtime: config.runtime,
      }),
      messages,
      threadId: turn.threadId,
      runId: turn.runId,
      tools: offered.tools.map((tool) => stoppableTool(tool, controller.signal)),
      lazyToolsConfig: {includeDescription: 'first-sentence'},
      retry: {maxRetries: 2},
      agentLoopStrategy: untilFinishReason(['length']),
      modelOptions: plan.modelOptions,
      debug: debug(),
      middleware: [
        withoutSandboxStatus(config.runtime),
        defineChatMiddleware({
          name: 'conciv-steer',
          setup: () => endOlderRuns(turn, entry),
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
        executeOutcomes(),
        ...(turn.kind === 'compact' ? [compactionStamp(stores.messages, config.runtime)] : []),
        defineChatMiddleware({
          name: 'conciv-run-record',
          setup: (ctx) =>
            inSpan(tracer, 'ChatServer.recordRun', turnAttributes(turn), async () => {
              const begin = stores.runs.beginRun({
                runId: turn.runId,
                threadId: turn.threadId,
                startedAt: Date.now(),
                ...(plan.launchFailed ? {} : {model: plan.adapter.model}),
              })
              await config.runtime.runInCurrentUnit(Effect.flatMap(begin, (row) => Ref.set(recorded, row)))
              const messageId = messages.findLast((message) => message.role === 'user')?.id
              await config.runtime.runInCurrentUnit(snapshotTurn(turn, {ctx, messageId}))
            }),
        }),
        withSandbox(sandbox, {locks}),
        agentFileEvents(config.runtime),
        toolHistory(),
        aiEvent(config.runtime),
        concivTurn(turn, plan, view, entry, offered.preface),
        ...tracing,
      ],
    })
    const {runId, threadId} = turn
    const preparedAt = Date.now()
    const terminalChunk = Ref.makeUnsafe<ChatEvent | undefined>(undefined)
    const outcome = Deferred.makeUnsafe<RunLifecycle>()
    const recover = Effect.fn('ChatServer.recover')(function* (exit: Exit.Exit<unknown, Error>) {
      yield* Effect.annotateCurrentSpan(turnAttributes(turn))
      const streamCause = Exit.isFailure(exit) ? Cause.map(exit.cause, originalFailure) : new Error('Stream closed')
      yield* Log.error('[ai] the chat stream failed before settlement', {runId, cause: streamCause})
      const stored = yield* Effect.exit(recordLifecycle(runId))
      const finishedAt = Date.now()
      const terminal = yield* Ref.get(terminalChunk)
      const error = {
        message: terminal?.type === EventType.RUN_ERROR ? terminal.message : 'The chat run could not finish',
      }
      if (Exit.isFailure(stored)) {
        yield* Log.error('[ai] reading the run after the stream failed also failed', {runId, cause: stored.cause})
      } else if (stored.value !== null) {
        const lifecycle = stored.value
        if (isRunPhaseTerminal(lifecycle.phase)) return lifecycle
        yield* Log.error('[ai] the failed stream left an active run', {runId, phase: lifecycle.phase})
        yield* stores.runs
          .updateRun(runId, {status: 'failed', finishedAt, error})
          .pipe(Effect.catchCause((cause) => Log.error('[ai] could not mark the run as failed', {runId, cause})))
      }
      const startedAt = (yield* Ref.get(recorded))?.startedAt ?? preparedAt
      return buildLifecycle({runId, threadId, startedAt, finishedAt, status: 'failed', error})
    })
    const failedEnding = Effect.gen(function* () {
      const lifecycle = yield* Deferred.await(outcome)
      return lifecycle.phase === 'failed' && (yield* Ref.get(recorded)) ? [runLifecycleEvent.create(lifecycle)] : []
    })
    const recordedEnding = Effect.gen(function* (): Effect.fn.Return<ChatEvent[]> {
      const lifecycle = yield* Deferred.await(outcome)
      const status = runLifecycleEvent.create(lifecycle)
      if (lifecycle.phase === 'aborted') return [status]
      const terminal = yield* Ref.get(terminalChunk)
      if (terminal?.type === EventType.RUN_ERROR) return [status, terminal]
      if (lifecycle.phase === 'failed')
        return [status, {type: EventType.RUN_ERROR, message: lifecycle.error ?? 'The chat run failed'}]
      const finish: ChatEvent = {
        type: EventType.RUN_FINISHED,
        threadId,
        runId,
        finishReason: 'stop',
        timestamp: Date.now(),
      }
      return [status, terminal ?? finish]
    })
    const ending = Effect.gen(function* () {
      const terminal = yield* Ref.get(terminalChunk)
      if (terminal?.type === EventType.RUN_ERROR && controller.signal.aborted) {
        yield* stores.runs.updateRun(runId, {
          status: 'failed',
          finishedAt: Date.now(),
          error: {message: terminal.message},
        })
      }
      const lifecycle = yield* terminalLifecycle(runId)
      yield* Deferred.succeed(outcome, lifecycle)
      if (lifecycle.phase !== 'aborted' && !controller.signal.aborted) return Stream.empty
      const results = interruptedChunks(entry.shown, {cancelled: lifecycle.phase === 'aborted', ids: config.ids})
      for (const result of results) followRun(entry.shown, result)
      const save = savingShown(
        threadId,
        saveStoppedTurn(stores.messages, {
          turn,
          processor: entry.shown,
          ids: config.ids,
          reason: lifecycle.phase === 'failed' ? 'error' : 'aborted',
        }),
      ).pipe(Effect.catchCause((cause) => Log.error('[ai] saving the stopped turn of a run failed', {runId, cause})))
      return Stream.concat(Stream.fromIterable(results), Stream.fromEffectDrain(save))
    })
    return stream.pipe(
      Stream.mapError((error) => catalogError(error.cause) ?? error),
      Stream.filterEffect((chunk) => {
        if (!endsTheRun(chunk)) return Effect.succeed(true)
        if (chunk.type === EventType.RUN_ERROR) return Effect.as(Ref.set(terminalChunk, chunk), false)
        if (chunk.type !== EventType.RUN_FINISHED) return Effect.succeed(false)
        return Effect.as(
          Ref.update(terminalChunk, (first) => first ?? chunk),
          false,
        )
      }),
      Stream.concat(Stream.unwrap(ending)),
      Stream.onExit((exit) =>
        Effect.gen(function* () {
          yield* Deferred.complete(outcome, recover(exit))
          yield* settle(turn, {lifecycle: yield* Deferred.await(outcome)})
        }),
      ),
      Stream.catchCause((cause) => Stream.concat(Stream.fromIterableEffect(failedEnding), Stream.failCause(cause))),
      Stream.concat(Stream.fromIterableEffect(recordedEnding)),
    )
  }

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
    if (active === null) return yield* stopPreparing(threadId, runIds)
    if (runIds !== undefined && !runIds.includes(active.runId)) return false
    if (active.cancelRequested === true) return false
    const entry = live.get(active.runId)
    if (entry?.stop) return false
    if (entry) entry.stop = 'cancel'
    yield* requestCancel(active.runId).pipe(
      Effect.ensuring(Effect.sync(() => entry?.controller.abort(RUN_CANCEL_REASON))),
    )
    return true
  }, Effect.uninterruptible)
  return {
    ...(yield* createDelivery({
      scope: config.scope,
      logSettings: config.logSettings,
      run,
      withdrawals,
      debug: debug(),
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
          yield* saveShown(
            stores.messages,
            threadId,
            processor,
            (message) => message,
            [],
            () => new Set<string>(),
          )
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
        debug: debug(),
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
