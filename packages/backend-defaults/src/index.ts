import {Result} from 'effect'
import type {EvlogError} from 'evlog'
import type {Caller} from '@conciv/protocol/schema/tool'
import {and, eq, isNotNull} from 'drizzle-orm'
import {Effect} from 'effect'
import {
  ChatEventType,
  codeModeActivity,
  codeModeRowId,
  sessionRunEvent,
  type ChatEvent,
  type CodeModeProgram,
} from '@conciv/types/chat-event-types'
import {type ChatMessage, type ModelMessage} from '@conciv/types/chat-message-types'
import {
  createChatServer,
  drizzleChatStores,
  inSpan,
  type Tracer,
  type ChatJoin,
  type ChatSend,
  type CodeDriver,
} from './ai.js'
import {cappedValue, type ChatHistoryWindow, type ChatHydration} from '@conciv/protocol'
import {chatRuns} from './db/run-schema.js'
import {markers} from './db/schema.js'
import {sessions} from '@conciv/backend-app-api/core/session/sql'
import type {RowStore} from './db/connection.js'
import {isSessionId, SessionId} from '@conciv/types/chat-types'
import type {UiAnswer} from '@conciv/types/ui-types'
import {createUiChannel} from './approvals.js'
import {MarkerId} from './marker-id.js'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {RunId} from './run-id.js'
import {chatToolSet, type CodeCapability, type UnavailableTool} from './code-mode.js'
import type {ChatTool} from '@conciv/types/chat-tool-types'
import type * as CodeModeCatalog from './core/codemode/catalog.js'
import {clearThread, runningThreadIds} from './stores.js'
import {createTranscriptImporter, messageHarnesses, normalizedMessages, toolNameNormalizer} from './transcript.js'
import {deletedSessionError, firstUserTitle, sessionDeleted, turnHooks, type TurnDeps} from './turn.js'
import {aiErrors, engineErrors, causeFrom} from '@conciv/errors'
import type {CodeModeJob, CodeModeWait, ProgramSink} from './code-mode-job.js'
import {withLostPrograms} from './codemode/program.js'
import {deadRows, withRows} from './engine/runtime/permission-rows.js'
import {Log} from '@internal/log'

export {
  assistCapabilities,
  toolCatalog,
  toolDomainCapabilities,
  type CodeCapability,
  type ToolCatalog,
  type ToolDomain,
  type UnavailableTool,
} from './code-mode.js'
export type {SessionPort} from './turn.js'
export {MarkerId} from './marker-id.js'

const FIRST_OUTPUT_TIMEOUT_MS = 30_000
const FIRST_START_TIMEOUT_MS = 30_000

type ChatPlaneDeps = TurnDeps & {
  store: RowStore
  firstOutputTimeoutMs?: number
  firstStartTimeoutMs?: number
  uiCallWaitMs?: number
  uiAnswerWaitMs?: number
  groupExitTimeoutMs?: number
  driver: CodeDriver | null
  openPermissions: (sessionId: SessionId) => Effect.Effect<ReadonlySet<string>>
  tracer: Tracer | undefined
  inbox: {promote: (sessionId: SessionId) => Promise<number | undefined>}
  ids: Maker
  codeModeJob: CodeModeJob
  codeModeWait: CodeModeWait
  livePrograms: () => Effect.Effect<ReadonlySet<string>>
}

export type CodeTool = {
  name: string
  description: string
  inputSchema: CodeCapability['inputSchema']
  run: (input: unknown, parentToolCallId: string, signal?: AbortSignal) => Promise<unknown>
}

export type CodeSandbox = {
  capabilities: {name: string; description: string}[]
  inventory: CodeModeCatalog.Inventory
  run: (code: string, report: ProgramSink, signal?: AbortSignal) => Promise<unknown>
  discover: {description: string; run: (toolNames: string[]) => Promise<unknown>} | null
  declaredCodes: ReadonlySet<string>
}

export type CodeRunner = {
  code: CodeSandbox | null
  direct: CodeTool[]
  unavailable: UnavailableTool[]
}

export type ChatPlane = {
  send: (request: ChatSend, signal?: AbortSignal) => AsyncGenerator<ChatEvent>
  join: (request: ChatJoin, signal?: AbortSignal) => AsyncGenerator<ChatEvent>
  hydrate: (sessionId: SessionId, window?: ChatHistoryWindow) => Effect.Effect<ChatHydration, EvlogError>
  history: (sessionId: SessionId) => Effect.Effect<ChatMessage[], EvlogError>
  stop: (sessionId: SessionId, runIds?: readonly string[]) => Effect.Effect<{ok: true; stopped: boolean}, EvlogError>
  compact: (sessionId: SessionId) => Effect.Effect<void, EvlogError>
  clear: (sessionId: SessionId) => Effect.Effect<void, EvlogError>
  endRuns: (sessionId: SessionId) => Effect.Effect<void, EvlogError>
  endAllRuns: () => Effect.Effect<void, EvlogError>
  live: (sessionId: SessionId) => Effect.Effect<boolean, EvlogError>
  record: (sessionId: SessionId, chunks: readonly ChatEvent[]) => Promise<void>
  saveProgram: (sessionId: SessionId, program: CodeModeProgram) => Promise<void>
  storeProgram: (sessionId: SessionId, program: CodeModeProgram) => Promise<void>
  storeActivity: (sessionId: SessionId, chunk: ChatEvent) => Promise<void>
  cancelDeadAsks: (sessionId: SessionId) => Effect.Effect<void, EvlogError>
  driving: (sessionId: SessionId) => boolean
  settled: (sessionId: SessionId) => Effect.Effect<void>
  recordRunError: (sessionId: SessionId, runId: string, message: string) => Promise<void>
  running: () => Effect.Effect<ReadonlySet<string>, EvlogError>
  answerUi: (sessionId: SessionId, toolCallId: string, value: unknown) => boolean
  askUi: (sessionId: SessionId) => Promise<UiAnswer>
  codeRunner: (sessionId: SessionId, publish: (chunk: ChatEvent) => void, caller: Caller) => Promise<CodeRunner | null>
  wake: (sessionId: SessionId) => Promise<void>
  catchUp: (sessionId: SessionId) => Effect.Effect<ChatEvent[]>
}

export async function createChatPlane(deps: ChatPlaneDeps): Promise<ChatPlane> {
  const stores = drizzleChatStores(deps.store, {
    runtime: deps.runtime,
    readHarness: (threadId) => Effect.map(deps.harnessFor(SessionId.parse(threadId)), (harness) => harness.id),
    saved: (threadId, messages, at) =>
      !isSessionId(threadId)
        ? Effect.void
        : deps.sessions
            .recordActivity(threadId, firstUserTitle(messages), at)
            .pipe(
              Effect.catch((cause) =>
                Log.error('[conciv] recording the activity of a session failed', {sessionId: threadId, cause}),
              ),
            ),
  })
  const ui = createUiChannel({callWaitMs: deps.uiCallWaitMs, answerWaitMs: deps.uiAnswerWaitMs, runtime: deps.runtime})
  const transcripts = createTranscriptImporter({
    harnessFor: deps.harnessFor,
    stores,
    toolNames: deps.toolNames,
    native: Effect.fn('Transcript.native')(function* (sessionId: SessionId) {
      const row = yield* deps.sessions.row(sessionId)
      return row === null || row.nativeId === null
        ? null
        : {nativeId: row.nativeId, cwd: row.cwd, harnessKind: row.harnessKind}
    }),
  })
  const server = await createChatServer({
    stores,
    sandbox: {dir: deps.cwd, groupExitTimeoutMs: deps.groupExitTimeoutMs},
    hooks: turnHooks(deps, {ui, transcripts, codeMode: deps.driver !== null}),
    codeModeResult: cappedValue,
    startTimeoutMs: deps.firstStartTimeoutMs ?? FIRST_START_TIMEOUT_MS,
    firstOutputTimeoutMs: deps.firstOutputTimeoutMs ?? FIRST_OUTPUT_TIMEOUT_MS,
    runtime: deps.runtime,
    driver: deps.driver,
    askPermission: (threadId, ask, signal) => deps.askPermission(SessionId.parse(threadId), ask, signal),
    tracer: deps.tracer,
    ids: deps.ids,
    codeModeJob: deps.codeModeJob,
    codeModeWait: deps.codeModeWait,
  })

  const cancelDead = Effect.fn('ChatPlane.cancelDead')(function* (
    sessionId: SessionId,
    open: ReadonlySet<string>,
    messages: readonly ChatMessage[],
  ) {
    const dead = deadRows(open, messages)
    for (const chunk of dead) {
      deps.sessions.publish(sessionId, chunk)
      yield* Effect.tryPromise({
        try: () => server.storeActivity(sessionId, chunk),
        catch: (cause) => engineErrors.PERMISSION_DECISION_FAILED(causeFrom(cause)),
      })
    }
    return dead
  })
  const hydrate = Effect.fn('ChatPlane.hydrate')(function* (
    sessionId: SessionId,
    window?: ChatHistoryWindow,
  ): Effect.fn.Return<ChatHydration, EvlogError> {
    yield* Effect.annotateCurrentSpan({'conciv.session.id': sessionId})
    if ((yield* stores.runs.activeRun(sessionId)) === null) {
      yield* server.settled(sessionId)
      if (window?.before === undefined && !(yield* sessionDeleted(deps.sessions, sessionId)))
        yield* transcripts.sync(sessionId)
    }
    const open = yield* deps.openPermissions(sessionId)
    const thread = yield* server.hydrate(sessionId, window)
    const shown = withLostPrograms(
      normalizedMessages(thread.messages, toolNameNormalizer(yield* deps.toolNames(sessionId))),
      yield* deps.livePrograms(),
      Date.now(),
    )
    const messages = withRows(shown, yield* cancelDead(sessionId, open, shown))
    const runs = yield* deps.store.db
      .select({runId: chatRuns.runId, harnessId: chatRuns.harnessId})
      .from(chatRuns)
      .where(eq(chatRuns.threadId, sessionId))
      .pipe(
        Effect.mapError((cause) => engineErrors.CHAT_HISTORY_FAILED({step: 'load chat history', ...causeFrom(cause)})),
      )
    return {
      messages,
      messageHarness: messageHarnesses(messages, Object.fromEntries(runs.map((run) => [run.runId, run.harnessId]))),
      activeRun: thread.activeRun,
      lastRun: thread.lastRun,
      interrupts: null,
      page: thread.page,
    }
  })
  const deliveredMessages = async (sessionId: SessionId, promoted: number | undefined): Promise<ModelMessage[]> =>
    promoted === undefined || promoted === 0 ? [] : (await stores.messages.loadThread(sessionId)).slice(-promoted)

  async function* send(request: ChatSend, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    if (!isSessionId(request.threadId) || (await stores.runs.known(request.runId))) {
      yield* server.send(request, signal)
      return
    }
    const delivered = await deliveredMessages(request.threadId, await deps.inbox.promote(request.threadId))
    yield* server.send(
      {
        ...request,
        messages: [...request.messages.slice(0, -1), ...delivered, ...request.messages.slice(-1)],
        delivered: deliveredIds(delivered),
      },
      signal,
    )
  }

  const deliverInbox = async (sessionId: SessionId): Promise<{driven: Promise<unknown>} | null> => {
    if (server.driving(sessionId) || (await stores.runs.findActiveRun(sessionId)) !== null) return null
    const delivered = await deliveredMessages(sessionId, await deps.inbox.promote(sessionId))
    if (delivered.length === 0) return null
    const runId = RunId.create(deps.ids)
    const driven = server
      .drive({threadId: sessionId, runId, kind: 'chat', delivered: deliveredIds(delivered), browserTabId: null}, [])
      .catch((error: unknown) =>
        deps.runtime.forkUnit(
          'chat.wake',
          Log.error('[chat] the run that delivers the session inbox failed', {sessionId, runId, cause: error}),
        ),
      )
    return {driven}
  }
  const waking = new Map<SessionId, {again: boolean}>()
  const ended = new AbortController()
  const wakeFailed =
    (sessionId: SessionId) =>
    (error: unknown): void => {
      deps.runtime.forkUnit(
        'chat.wake',
        Log.error('[chat] waking a session for its inbox failed', {sessionId, cause: error}),
      )
    }
  const wakeAgain = (sessionId: SessionId, waked: {again: boolean}): Promise<void> => {
    waking.delete(sessionId)
    return waked.again ? wake(sessionId) : Promise.resolve()
  }
  const wake = async (sessionId: SessionId): Promise<void> => {
    if (ended.signal.aborted) return
    const inFlight = waking.get(sessionId)
    if (inFlight !== undefined) {
      inFlight.again = true
      return
    }
    const waked = {again: false}
    waking.set(sessionId, waked)
    const delivering = await deliverInbox(sessionId).catch(async (error: unknown) => {
      await wakeAgain(sessionId, waked).catch(wakeFailed(sessionId))
      throw error
    })
    if (delivering === null) return wakeAgain(sessionId, waked)
    void delivering.driven.then(() => wakeAgain(sessionId, waked)).catch(wakeFailed(sessionId))
  }

  const endRuns = (sessionId: SessionId) => server.endRuns(sessionId)

  const compactSession = Effect.fn('ChatPlane.compact')(function* (sessionId: SessionId) {
    yield* Effect.annotateCurrentSpan({'conciv.session.id': sessionId})
    if (yield* sessionDeleted(deps.sessions, sessionId)) return yield* Effect.fail(deletedSessionError(sessionId))
    yield* server.stop(sessionId)
    const {messages} = yield* hydrate(sessionId)
    const afterMessageId = messages.at(-1)?.id ?? null
    const marked = yield* deps.store.db
      .transaction((tx) =>
        Effect.gen(function* () {
          const tombstone = yield* tx
            .select({id: sessions.id})
            .from(sessions)
            .where(and(eq(sessions.id, sessionId), isNotNull(sessions.deletedAt)))
          if (tombstone.length > 0) return false
          yield* tx.insert(markers).values({id: MarkerId.create(deps.ids), sessionId, afterMessageId, kind: 'compact'})
          return true
        }),
      )
      .pipe(Effect.mapError((cause) => engineErrors.COMPACTION_FAILED(causeFrom(cause))))
    if (!marked) return yield* Effect.fail(deletedSessionError(sessionId))
    yield* Effect.tryPromise({
      try: () =>
        server.drive({threadId: sessionId, runId: RunId.create(deps.ids), kind: 'compact', browserTabId: null}, []),
      catch: (cause) => engineErrors.COMPACTION_FAILED(causeFrom(cause)),
    })
  }, Effect.uninterruptible)

  const buildCodeRunner = async (
    sessionId: SessionId,
    publish: (chunk: ChatEvent) => void,
    caller: Caller,
  ): Promise<CodeRunner | null> => {
    const model = (await deps.runtime.runInCurrentUnit(deps.sessions.row(sessionId)))?.model ?? null
    const capabilities = await deps.capabilities(sessionId)
    const toolSet = chatToolSet(
      capabilities,
      {sessionId, agentId: sessionId, model, ...caller},
      deps.driver !== null,
      deps.runtime,
    )
    const runner = server.codeRunner([...toolSet.codeMode, ...toolSet.refusing], toolSet.search)
    if (runner === null && toolSet.direct.length === 0 && toolSet.unavailable.length === 0) return null
    const emit = (name: string, value: Record<string, unknown>) =>
      publish({type: ChatEventType.CUSTOM, name, value, timestamp: Date.now()})
    const direct = codeTools(toolSet.direct, toolSet.directed, emit)
    const inventory = toolSet.inventory
    if (runner === null || inventory === undefined) return {code: null, direct, unavailable: toolSet.unavailable}
    return {
      code: {
        capabilities: toolSet.codeMode.map((tool) => ({name: tool.name, description: tool.description})),
        inventory,
        run: (code, report, signal) =>
          runner.run(
            code,
            (name, value) => {
              if (!report(name, value)) emit(name, value)
            },
            signal,
          ),
        discover: runner.discover,
        declaredCodes: new Set(capabilities.flatMap((capability) => capability.errors.map(({code}) => code))),
      },
      direct,
      unavailable: toolSet.unavailable,
    }
  }

  return {
    send,
    join: (request, signal) => server.join(request, signal),
    hydrate,
    history: (sessionId) => hydrate(sessionId).pipe(Effect.map((thread) => thread.messages)),
    stop: (sessionId, runIds) =>
      server.stop(sessionId, runIds).pipe(Effect.map((stopped): {ok: true; stopped: boolean} => ({ok: true, stopped}))),
    compact: compactSession,
    clear: (sessionId) => endRuns(sessionId).pipe(Effect.andThen(clearThread(deps.store, sessionId))),
    endRuns,
    endAllRuns: Effect.fn('ChatPlane.endAllRuns')(function* () {
      ended.abort()
      yield* server.endAllRuns()
    }),
    live: (sessionId) => Effect.map(stores.runs.activeRun(sessionId), (run) => run !== null),
    record: (sessionId, chunks) => server.record(sessionId, chunks),
    saveProgram: (sessionId, program) =>
      server.saveActivity(sessionId, codeModeActivity.snapshot(codeModeRowId(program.job), program)),
    storeProgram: (sessionId, program) =>
      server.storeActivity(sessionId, codeModeActivity.snapshot(codeModeRowId(program.job), program)),
    storeActivity: (sessionId, chunk) => server.storeActivity(sessionId, chunk),
    cancelDeadAsks: Effect.fn('ChatPlane.cancelDeadAsks')(function* (sessionId: SessionId) {
      const open = yield* deps.openPermissions(sessionId)
      yield* cancelDead(sessionId, open, (yield* server.hydrate(sessionId)).messages)
    }),
    driving: (sessionId) => server.driving(sessionId),
    settled: (sessionId) => server.settled(sessionId),
    recordRunError: async (sessionId, runId, message) => {
      const run = (await stores.runs.listByThread(sessionId)).find((stored) => stored.runId === runId)
      if (run === undefined) throw aiErrors.RUN_NOT_IN_SESSION({runId, sessionId})
      await stores.runs.update(runId, {error: {message}})
    },
    running: () => runningThreadIds(deps.store),
    answerUi: (sessionId, toolCallId, value) => ui.answer(sessionId, toolCallId, value),
    askUi: (sessionId) => ui.ask(sessionId),
    catchUp: Effect.fn('ChatPlane.catchUp')(function* (sessionId: SessionId) {
      const active = yield* Effect.result(stores.runs.activeRun(sessionId))
      if (Result.isFailure(active)) {
        yield* Log.error('[chat] reading the active run for a new subscriber failed', {cause: active.failure})
        return []
      }
      return active.success === null ? [] : [sessionRunEvent.create({runId: active.success.runId})]
    }),
    wake: (sessionId) => wake(sessionId).catch(wakeFailed(sessionId)),
    codeRunner: (sessionId, publish, caller) =>
      inSpan(deps.tracer, 'ChatPlane.codeRunner', {'conciv.session.id': sessionId}, () =>
        buildCodeRunner(sessionId, publish, caller),
      ),
  }
}

function deliveredIds(messages: readonly ModelMessage[]): string[] {
  return messages.flatMap((message) => (message.id === undefined ? [] : [message.id]))
}

type Emitter = (name: string, value: Record<string, unknown>) => void

function codeTools(tools: readonly ChatTool[], capabilities: readonly CodeCapability[], emitter: Emitter): CodeTool[] {
  return tools.flatMap((tool): CodeTool[] => {
    const execute = tool.execute
    const capability = capabilities.find((entry) => entry.name === tool.name)
    if (!execute || capability === undefined) return []
    return [
      {
        name: tool.name,
        description: tool.description,
        inputSchema: capability.inputSchema,
        run: async (input, parentToolCallId, signal) =>
          execute(input, {
            toolCallId: parentToolCallId,
            emitCustomEvent: emitter,
            abortSignal: signal,
          }),
      },
    ]
  })
}
export * as ConfigAgentPlugin from './core/config/plugin/agent.js'
export * as SkillInstructions from './core/skill/instructions.js'
export * as InstructionState from './core/session/instruction-state.js'
export * as SessionProjector from './core/session/projector.js'
export * as SessionInbox from './core/session/inbox.js'
export * as SessionSynthetic from './core/session/synthetic.js'
export * as FileSystem from './core/filesystem.js'
export * as FileSystemSearch from './core/filesystem/search.js'
export * as Ripgrep from './core/ripgrep.js'
export * as RipgrepBinary from './core/ripgrep/binary.js'
export * as CodeModeCatalog from './core/codemode/catalog.js'
export * as CodeModeInstructions from './core/codemode/instructions.js'
export * as CodeMode from './codemode/codemode.js'
export * as CodeModeToolRuntime from './codemode/tool-runtime.js'
export * as Observability from './util/observability.js'
export * as PluginInternal from './core/plugin/internal.js'
export * as ImageLayer from './core/image/layer.js'
export * as DatabaseLayer from './core/database/layer.js'
