import {Result} from 'effect'
import {RunId} from './run-id.js'
import type {EvlogError} from 'evlog'
import {markers} from './db/schema.js'
import {MarkerId} from './marker-id.js'
import {Log} from '@internal/log/effect'
import {chatRuns} from './db/run-schema.js'
import {and, eq, isNotNull} from 'drizzle-orm'
import {createUiChannel} from './approvals.js'
import {Effect, Fiber, type Scope} from 'effect'
import type {RowStore} from './db/connection.js'
import type {UiAnswer} from '@conciv/types/ui-types'
import {withLostPrograms} from './codemode/program.js'
import type {Caller} from '@conciv/protocol/schema/tool'
import {clearThread, runningThreadIds} from './stores.js'
import type {Maker} from '@conciv/protocol/schema/identifier'
import type {ToolRequest} from '@conciv/types/tool-call-types'
import {isSessionId, SessionId} from '@conciv/types/chat-types'
import {aiErrors, causeFrom, engineErrors} from '@conciv/errors'
import {sessions} from '@conciv/backend-app-api/core/session/sql'
import type * as CodeModeCatalog from './core/codemode/catalog.js'
import {deadRows, withRows} from './engine/runtime/permission-rows.js'
import type {CodeModeJob, CodeModeWait, ProgramSink} from './code-mode-job.js'
import {type ChatMessage, type ModelMessage} from '@conciv/types/chat-message-types'
import {cappedValue, type ChatHistoryWindow, type ChatHydration} from '@conciv/protocol'
import {chatToolSet, type CodeCapability, directValue, type UnavailableTool} from './code-mode.js'
import {deletedSessionError, firstUserTitle, sessionDeleted, type TurnDeps, turnHooks} from './turn.js'
import {createTranscriptImporter, messageHarnesses, normalizedMessages, toolNameNormalizer} from './transcript.js'
import {
  type ChatJoin,
  type ChatSend,
  type CodeDriver,
  createChatServer,
  drizzleChatStores,
  type Meter,
  type Tracer,
} from './ai.js'
import {
  type ChatEvent,
  ChatEventType,
  codeModeActivity,
  type CodeModeProgram,
  codeModeRowId,
  sessionRunEvent,
} from '@conciv/types/chat-event-types'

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
  scope: Scope.Scope
  logSettings: import('@internal/log/server').LogSettings.Interface
  store: RowStore
  firstOutputTimeoutMs?: number
  firstStartTimeoutMs?: number
  uiCallWaitMs?: number
  uiAnswerWaitMs?: number
  groupExitTimeoutMs?: number
  driver: CodeDriver | null
  openPermissions: (sessionId: SessionId) => Effect.Effect<ReadonlySet<string>>
  tracer: Tracer | undefined
  meter: Meter | undefined
  inbox: {promote: (sessionId: SessionId) => Effect.Effect<number | undefined, EvlogError>}
  ids: Maker
  codeModeJob: CodeModeJob
  codeModeWait: CodeModeWait
  livePrograms: () => Effect.Effect<ReadonlySet<string>>
}

export type CodeTool = {
  name: string
  description: string
  inputSchema: CodeCapability['inputSchema']
  run: (input: unknown, parentToolCallId: string, signal?: AbortSignal) => Effect.Effect<unknown, EvlogError>
}

export type CodeSandbox = {
  capabilities: {name: string; description: string}[]
  inventory: CodeModeCatalog.Inventory
  run: (code: string, report: ProgramSink, signal?: AbortSignal) => Effect.Effect<unknown, EvlogError>
  discover: {description: string; run: (toolNames: string[]) => Effect.Effect<unknown, EvlogError>} | null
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
  record: (sessionId: SessionId, chunks: readonly ChatEvent[]) => Effect.Effect<void, EvlogError>
  saveProgram: (sessionId: SessionId, program: CodeModeProgram) => Effect.Effect<void, EvlogError>
  storeProgram: (sessionId: SessionId, program: CodeModeProgram) => Effect.Effect<void, EvlogError>
  storeActivity: (sessionId: SessionId, chunk: ChatEvent) => Effect.Effect<void, EvlogError>
  cancelDeadAsks: (sessionId: SessionId) => Effect.Effect<void, EvlogError>
  driving: (sessionId: SessionId) => boolean
  settled: (sessionId: SessionId) => Effect.Effect<void>
  recordRunError: (sessionId: SessionId, runId: string, message: string) => Effect.Effect<void, EvlogError>
  running: () => Effect.Effect<ReadonlySet<string>, EvlogError>
  answerUi: (sessionId: SessionId, toolCallId: string, value: unknown) => boolean
  askUi: (sessionId: SessionId) => Effect.Effect<UiAnswer>
  codeRunner: (
    sessionId: SessionId,
    publish: (chunk: ChatEvent) => void,
    caller: Caller,
  ) => Effect.Effect<CodeRunner | null, EvlogError>
  wake: (sessionId: SessionId) => Effect.Effect<void>
  catchUp: (sessionId: SessionId) => Effect.Effect<ChatEvent[]>
}

export const createChatPlane = Effect.fn('Engine.createChatPlane')(function* (
  deps: ChatPlaneDeps,
): Effect.fn.Return<ChatPlane, EvlogError> {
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
  const server = yield* createChatServer({
    scope: deps.scope,
    logSettings: deps.logSettings,
    stores,
    sandbox: {dir: deps.cwd, groupExitTimeoutMs: deps.groupExitTimeoutMs},
    hooks: turnHooks(deps, {ui, transcripts, codeMode: deps.driver !== null}),
    codeModeResult: cappedValue,
    startTimeoutMs: deps.firstStartTimeoutMs ?? FIRST_START_TIMEOUT_MS,
    firstOutputTimeoutMs: deps.firstOutputTimeoutMs ?? FIRST_OUTPUT_TIMEOUT_MS,
    runtime: deps.runtime,
    driver: deps.driver,
    askPermission: (threadId, ask) => deps.askPermission(SessionId.parse(threadId), ask),
    tracer: deps.tracer,
    meter: deps.meter,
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
      yield* server.storeActivity(sessionId, chunk)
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
  const deliveredMessages = Effect.fn('ChatPlane.deliveredMessages')(function* (id: SessionId) {
    const promoted = yield* deps.inbox.promote(id)
    return promoted === undefined || promoted === 0 ? [] : (yield* stores.messages.wholeThread(id)).slice(-promoted)
  })

  async function* send(request: ChatSend, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
    if (!isSessionId(request.threadId) || (await deps.runtime.runInCurrentUnit(stores.runs.known(request.runId)))) {
      yield* server.send(request, signal)
      return
    }
    const delivered = await deps.runtime.runInCurrentUnit(deliveredMessages(request.threadId))
    yield* server.send(
      {
        ...request,
        messages: [...request.messages.slice(0, -1), ...delivered, ...request.messages.slice(-1)],
        delivered: deliveredIds(delivered),
      },
      signal,
    )
  }

  const deliverInbox = Effect.fn('ChatPlane.deliverInbox')(function* (sessionId: SessionId) {
    if (server.driving(sessionId) || (yield* stores.runs.activeRun(sessionId)) !== null) return null
    const delivered = yield* deliveredMessages(sessionId)
    if (delivered.length === 0) return null
    const runId = RunId.create(deps.ids)
    return yield* server
      .drive({threadId: sessionId, runId, kind: 'chat', delivered: deliveredIds(delivered), browserTabId: null}, [])
      .pipe(
        Effect.catch((cause) =>
          Log.error('[chat] the run that delivers the session inbox failed', {sessionId, runId, cause}),
        ),
        Effect.forkIn(deps.scope, {startImmediately: true}),
      )
  })
  const waking = new Map<SessionId, {again: boolean}>()
  const ended = new AbortController()
  const wake = Effect.fn('ChatPlane.wake')(function* (sessionId: SessionId): Effect.fn.Return<void> {
    if (ended.signal.aborted) return
    const inFlight = waking.get(sessionId)
    if (inFlight) {
      inFlight.again = true
      return
    }
    const pending = {again: false}
    waking.set(sessionId, pending)
    const finish = Effect.suspend(() => {
      waking.delete(sessionId)
      return pending.again ? wake(sessionId) : Effect.void
    })
    const delivery = yield* Effect.result(deliverInbox(sessionId))
    if (delivery._tag === 'Failure') {
      yield* Log.warn('[chat] waking a session for its inbox failed', {sessionId, cause: delivery.failure})
      return yield* finish
    }
    const driven = delivery.success
    if (driven === null) return yield* finish
    yield* Fiber.await(driven).pipe(Effect.ensuring(finish), Effect.forkIn(deps.scope))
  }, Effect.uninterruptible)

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
    yield* server.drive({threadId: sessionId, runId: RunId.create(deps.ids), kind: 'compact', browserTabId: null}, [])
  }, Effect.uninterruptible)

  const buildCodeRunner = Effect.fn('ChatPlane.codeRunner')(function* (
    sessionId: SessionId,
    publish: (chunk: ChatEvent) => void,
    caller: Caller,
  ): Effect.fn.Return<CodeRunner | null, EvlogError> {
    yield* Effect.annotateCurrentSpan({'conciv.session.id': sessionId})
    const model = (yield* deps.sessions.row(sessionId))?.model ?? null
    const capabilities = yield* deps.capabilities(sessionId)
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
    const direct = codeTools(toolSet.directed, {sessionId, agentId: sessionId, model, ...caller})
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
  })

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
    recordRunError: Effect.fn('ChatPlane.recordRunError')(function* (
      sessionId: SessionId,
      runId: string,
      message: string,
    ) {
      const run = yield* stores.runs.readRun(runId)
      if (run?.threadId !== sessionId) return yield* Effect.fail(aiErrors.RUN_NOT_IN_SESSION({runId, sessionId}))
      yield* stores.runs.updateRun(runId, {error: {message}})
    }),
    running: () => runningThreadIds(deps.store),
    answerUi: (sessionId, toolCallId, value) => ui.answer(sessionId, toolCallId, value),
    askUi: (sessionId) => ui.wait(sessionId),
    catchUp: Effect.fn('ChatPlane.catchUp')(function* (sessionId: SessionId) {
      const active = yield* Effect.result(stores.runs.activeRun(sessionId))
      if (Result.isFailure(active)) {
        yield* Log.error('[chat] reading the active run for a new subscriber failed', {cause: active.failure})
        return []
      }
      return active.success === null ? [] : [sessionRunEvent.create({runId: active.success.runId})]
    }),
    wake,
    codeRunner: buildCodeRunner,
  }
})

function deliveredIds(messages: readonly ModelMessage[]): string[] {
  return messages.flatMap((message) => (message.id === undefined ? [] : [message.id]))
}

function codeTools(capabilities: readonly CodeCapability[], request: ToolRequest): CodeTool[] {
  return capabilities.map((capability) => ({
    name: capability.name,
    description: capability.description,
    inputSchema: capability.inputSchema,
    run: (input, toolCallId, signal) =>
      capability
        .execute(input, {...request, toolCallId, signal})
        .pipe(Effect.map(({value, files, text}) => cappedValue(directValue(value, files, text)))),
  }))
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
