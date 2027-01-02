import {EvlogError} from 'evlog'
import type {Scope} from 'effect'
import {Cause, Effect, Exit} from 'effect'
import type {EngineRuntime} from '../lib/logging.js'
import {aiErrors, declaredText} from '@conciv/errors'
import type {RequestUnit} from '@internal/log/server'
import type {Caller} from '@conciv/protocol/schema/tool'
import type {SessionScope} from '../runtime/scope-types.js'
import type {Maker} from '@conciv/protocol/schema/identifier'
import type {CallEnd, callTrace, HubOrigin} from './call-trace.js'
import type {ListedTabsAnswer} from '@conciv/protocol/schema/browser-tab'
import {type OutsideCalls, readHeldExit} from '../runtime/outside-calls.js'
import type {BrowserTabId, HarnessSessionId, NativeSessionRef, SessionId} from '@conciv/types/chat-types'
import {EXECUTE_TOOL_NAME, type ExecuteResult, ExecuteResultSchema} from '@conciv/protocol/execute-schemas'
import {
  type ChatEvent,
  codeModeActivity,
  codeModeCallEvent,
  codeModeErrorEvent,
  codeModeRowId,
} from '@conciv/types/chat-event-types'
import {
  type CodeModeJob,
  type CodeModeWait,
  handedOffReply,
  type ProgramEmit,
  type ProgramSink,
  waitedReply,
} from '../../code-mode-job.js'
import {
  type ChatPlane,
  CodeModeCatalog,
  type CodeRunner,
  type CodeSandbox,
  type CodeTool,
  type ToolCatalog,
  type UnavailableTool,
} from '../../index.js'
import {
  cappedText,
  cappedValue,
  codeDiscoverReply,
  codeExecuteReply,
  type CodeExecuteResult,
  type CodeReply,
  failureText,
  safeStringify,
  toolValueReply,
} from '@conciv/protocol'

export type CallDeps = {
  codeRunner: (
    sessionId: SessionId,
    publish: (chunk: ChatEvent) => void,
    caller: Caller,
  ) => Effect.Effect<CodeRunner | null, EvlogError>
  catalog: Effect.Effect<ToolCatalog, EvlogError>
  unavailable: (tool: UnavailableTool) => void
  driving: ChatPlane['driving']
  forSession: (sessionId: SessionId) => SessionScope
  agentSession: (ref: NativeSessionRef) => Effect.Effect<SessionId, EvlogError>
  anonymousSession: () => Effect.Effect<SessionId, EvlogError>
  engine: {harnessKind: string; cwd: string}
  tabRows: (only: {tab?: BrowserTabId; session?: SessionId}) => Effect.Effect<ListedTabsAnswer, EvlogError>
  tabOpen: (tabId: BrowserTabId) => Effect.Effect<boolean, EvlogError>
  sessionExists: (sessionId: SessionId) => Effect.Effect<boolean, EvlogError>
  admitOutside: (
    scope: SessionScope,
    caller: {client: string | null; browserTabId: BrowserTabId | null},
  ) => Effect.Effect<string | null, EvlogError>
  hubRefusal: (client: string | null) => Effect.Effect<string | null>
  runtime: EngineRuntime
  requestUnit: RequestUnit
  ids: Maker
  codeModeJob: CodeModeJob
  codeModeWait: CodeModeWait
  outsideScope: Scope.Scope
  outsideCalls: OutsideCalls
  stopping: () => boolean
}

type CallTrace = ReturnType<typeof callTrace>

export type CallRequest = {
  caller: CallerSession
  clientSession: HarnessSessionId | null
  trace: CallTrace
  signal: AbortSignal
}

export type CallKind = 'act' | 'read'

export type CallerSession = {
  bound: boolean
  open: Effect.Effect<SessionScope, EvlogError>
}

export type CallerAsk = {
  session: SessionId | null
  nativeId: HarnessSessionId | null
  hub: HubOrigin | null
}

export const resolveCaller = Effect.fn('core.sessions.resolveCaller')(function* (
  deps: CallDeps,
  ask: CallerAsk,
): Effect.fn.Return<CallerSession> {
  const open = yield* Effect.cached(
    Effect.gen(function* () {
      if (ask.session !== null) return deps.forSession(ask.session)
      if (ask.nativeId === null) return deps.forSession(yield* deps.anonymousSession())
      return deps.forSession(
        yield* deps.agentSession({
          harnessKind: ask.hub?.harnessKind ?? deps.engine.harnessKind,
          cwd: deps.engine.cwd,
          nativeId: ask.nativeId,
        }),
      )
    }),
  )
  return {
    bound: ask.hub === null && (ask.session !== null || ask.nativeId !== null),
    open,
  }
})

export type AdmissionAsk = {
  request: CallRequest
  target: {tab?: BrowserTabId; session?: SessionId}
  kind: CallKind
}

export type AdmittedCall = {admitted: Admitted; request: CallRequest}

export type Admitted = {
  scope: SessionScope
  session: SessionId | null
  browserTabId: BrowserTabId | null
  allow: Effect.Effect<string | null, EvlogError>
}

export type CodeSession = {
  execute: (typescriptCode: string) => Effect.Effect<CodeReply, EvlogError>
  discover: (toolNames: string[]) => Effect.Effect<CodeReply, EvlogError>
  direct: (name: string, input: unknown) => Effect.Effect<CodeReply, EvlogError>
  wait: (jobs: readonly string[] | undefined) => Effect.Effect<CodeReply, EvlogError>
}

type CallPublisher = {
  publish: (chunks: readonly ChatEvent[]) => Effect.Effect<void>
  settle: () => Effect.Effect<void>
  trace: CallTrace
  run: {threadId: string; live: boolean}
  signal: AbortSignal
  stopping: () => boolean
  runOutside: <A, E>(call: Effect.Effect<A, E>) => Effect.Effect<Exit.Exit<A, E>>
}

type CodeExecuteError = Extract<CodeExecuteResult, {ok: false}>['error']

const DECLARED_ERROR_PREFIX = /^((?:[a-z][a-z0-9-]*\.)*[A-Z][A-Z0-9_]+): /

export function admitCaller(deps: CallDeps, request: CallRequest): Effect.Effect<string | null> {
  const origin = request.trace.hub
  return origin === null ? Effect.succeed(null) : deps.hubRefusal(origin.client)
}

export const admit = Effect.fn('core.mcp.admit')(function* (
  deps: CallDeps,
  call: AdmissionAsk,
): Effect.fn.Return<Admitted | string, EvlogError> {
  const {request, target, kind} = call
  const refused = yield* admitCaller(deps, request)
  if (refused !== null) return refused
  const {tab, session} = target
  if (kind === 'act' && tab !== undefined && !(yield* deps.tabOpen(tab)))
    return declaredText(aiErrors.TAB_NOT_OPEN({tab}))
  const browserTabId = tab ?? null
  const hub = request.trace.hub
  if (hub !== null)
    return yield* admitHub(deps, {caller: request.caller, client: hub.client, browserTabId, session, kind})
  const scope = request.caller.bound ? yield* request.caller.open : null
  if (session !== undefined && session !== scope?.id) return declaredText(aiErrors.SESSION_NOT_YOURS({session}))
  return {
    scope: scope ?? (yield* request.caller.open),
    session: session ?? null,
    browserTabId,
    allow: Effect.succeed(null),
  }
})

const admitHub = Effect.fn('core.mcp.admitHub')(function* (
  deps: CallDeps,
  ask: {
    caller: CallerSession
    client: string | null
    browserTabId: BrowserTabId | null
    session: SessionId | undefined
    kind: CallKind
  },
): Effect.fn.Return<Admitted | string, EvlogError> {
  const {client, browserTabId, session, kind} = ask
  if (session !== undefined && !(yield* deps.sessionExists(session))) return `session "${session}" does not exist`
  const scope = session === undefined ? yield* ask.caller.open : deps.forSession(session)
  const allow = deps
    .admitOutside(scope, {client, browserTabId})
    .pipe(Effect.flatMap((refused) => (refused === null ? deps.hubRefusal(client) : Effect.succeed(refused))))
  return {
    scope,
    session: session ?? null,
    browserTabId,
    allow: kind === 'act' ? allow : Effect.succeed(null),
  }
})

export function failedReply(error: unknown): CodeReply {
  return {content: [{type: 'text', text: error instanceof Error ? error.message : String(error)}], isError: true}
}

function splitUnavailable(runner: CodeRunner | null, toolNames: string[]) {
  const named = (runner?.unavailable ?? []).filter((tool) => toolNames.includes(tool.name))
  return {
    asked: toolNames.filter((name) => !named.some((tool) => tool.name === name)),
    told: named.map((tool) => ({name: tool.name, error: declaredText(tool.error)})),
  }
}

function listedReply(sandbox: CodeSandbox): CodeReply {
  return {content: [{type: 'text', text: safeStringify({namespaces: CodeModeCatalog.names(sandbox.inventory)})}]}
}

export function refusedReply(refusal: string): CodeReply {
  return {content: [{type: 'text', text: refusal}], isError: true}
}

const allowedRun = Effect.fn('core.mcp.allowedRun')(function* (
  admitted: Admitted,
  run: Effect.Effect<CodeReply, EvlogError>,
) {
  const refused = yield* admitted.allow
  return refused === null ? yield* run : refusedReply(refused)
})

export const openCodeSession = Effect.fn('core.mcp.openSession')(function* (
  deps: CallDeps,
  admission: AdmittedCall,
): Effect.fn.Return<CodeSession, EvlogError> {
  const {admitted, request} = admission
  const {scope, session, browserTabId} = admitted
  const hub = request.trace.hub
  const caller: Caller =
    hub === null
      ? {origin: 'mcp', client: null, clientSession: null, browserTabId}
      : {origin: 'hub', client: hub.client, clientSession: request.clientSession, browserTabId}
  const run = {threadId: scope.id, live: yield* scope.run.live()}
  const mirror = request.trace.mirror(run, {
    publish: scope.stream.publish,
    record: scope.run.record,
    driving: () => deps.driving(scope.id),
    scope: deps.outsideScope,
  })
  const enqueue = (send: Effect.Effect<void>) =>
    deps.runtime.runSyncInCurrentUnit(Effect.forkIn(send, deps.outsideScope, {startImmediately: true}))
  const publish = (chunk: ChatEvent): void => {
    enqueue(mirror.publish([request.trace.mark(chunk)]))
  }
  const emit: ProgramEmit = (program) => {
    enqueue(mirror.show([codeModeActivity.snapshot(codeModeRowId(program.job), program)]))
  }
  const runner = yield* deps.codeRunner(scope.id, publish, caller)
  const calls: CallPublisher = {
    publish: mirror.publish,
    settle: mirror.settle,
    trace: request.trace,
    run,
    signal: request.signal,
    stopping: deps.stopping,
    runOutside: (call) =>
      deps.outsideCalls.run({sessionId: scope.id, callId: request.trace.callId, running: request.trace.running}, call),
  }
  const missing = (name: string): CodeReply => failedReply(aiErrors.TOOL_NOT_IN_SESSION({name, session: scope.id}))
  const sandbox = runner?.code ?? null
  const callId = request.trace.callId
  return {
    execute: (typescriptCode) =>
      Effect.gen(function* () {
        if (sandbox === null) return missing(EXECUTE_TOOL_NAME)
        const result = yield* deps.codeModeJob<CodeExecuteResult>({
          sessionID: scope.id,
          caller,
          callId,
          signal: request.signal,
          run: (signal, report) =>
            Effect.gen(function* () {
              const refused = yield* admitted.allow
              if (refused !== null) return {ok: false as const, error: {message: refused}, logs: [], calls: []}
              return yield* runExecute(sandbox, {...calls, signal, typescriptCode, report})
            }),
          outcome: (done) => ({text: replyText(codeExecuteReply(done)), failed: !done.ok}),
          handedOff: (id) => ({ok: true, result: handedOffReply(id, session), logs: [], calls: [callId]}),
          stopped: () => ({
            ok: false,
            error: {message: stoppedText({name: EXECUTE_TOOL_NAME, stopping: deps.stopping})},
            logs: [],
            calls: [callId],
          }),
          named: (done) => done,
          emit,
        })
        return codeExecuteReply(result)
      }),
    discover: (toolNames) =>
      allowedRun(
        admitted,
        Effect.gen(function* (): Effect.fn.Return<CodeReply, EvlogError> {
          if (toolNames.length === 0 && sandbox !== null) return listedReply(sandbox)
          const discover = sandbox?.discover ?? null
          const {asked, told} = splitUnavailable(runner, toolNames)
          if (asked.length === 0 && told.length > 0)
            return {content: [{type: 'text', text: safeStringify({unavailable: told})}]}
          if (discover === null) return missing('discover_tools')
          const reply = codeDiscoverReply({tools: cappedValue(yield* discover.run(asked))})
          if (told.length === 0) return reply
          return {...reply, content: [...reply.content, {type: 'text', text: safeStringify({unavailable: told})}]}
        }),
      ),
    direct: (name, input) =>
      allowedRun(
        admitted,
        Effect.gen(function* (): Effect.fn.Return<CodeReply, EvlogError> {
          const tool = runner?.direct.find((candidate) => candidate.name === name)
          const unavailable = runner?.unavailable.find((candidate) => candidate.name === name)
          if (unavailable !== undefined) return refusedReply(declaredText(unavailable.error))
          if (tool === undefined) return missing(name)
          return yield* runDirect(tool, {...calls, input})
        }),
      ),
    wait: (jobs) =>
      Effect.gen(function* (): Effect.fn.Return<CodeReply, EvlogError> {
        const waited = cappedValue(waitedReply(yield* deps.codeModeWait(scope.id, jobs, caller, emit), session))
        return {content: [{type: 'text', text: safeStringify(waited)}]}
      }),
  }
})

function replyText(reply: CodeReply): string {
  return reply.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
}

function readCallEnd(outcome: {exit: Exit.Exit<unknown, unknown>; reply: CodeReply}): CallEnd {
  if (Exit.hasInterrupts(outcome.exit)) return 'aborted'
  return outcome.reply.isError === true ? 'failed' : 'completed'
}

const publishResult = Effect.fn('core.mcp.publishResult')(function* (
  calls: CallPublisher,
  outcome: {exit: Exit.Exit<unknown, unknown>; reply: CodeReply},
) {
  yield* calls.publish(calls.trace.result(calls.run, replyText(outcome.reply), readCallEnd(outcome)))
  yield* calls.settle()
})

function stoppedText(call: {name: string; stopping: () => boolean}): string {
  const name = call.name
  return call.stopping() ? aiErrors.ENGINE_STOPPED({name}).message : aiErrors.TOOL_STOPPED({name}).message
}

function readFailure(exit: Exit.Exit<unknown, unknown>, call: {name: string; stopping: () => boolean}): string {
  if (Exit.isSuccess(exit)) return ''
  if (Exit.hasInterrupts(exit)) return stoppedText(call)
  const failure = Cause.squash(exit.cause)
  if (!EvlogError.isEvlogError(failure)) return failureText(failure)
  return failure.fix === undefined ? failure.message : `${failure.message} ${failure.fix}`
}

function readExecuted(exit: Exit.Exit<unknown, unknown>, call: {stopping: () => boolean}): ExecuteResult {
  if (Exit.isFailure(exit))
    return {success: false, error: {message: readFailure(exit, {name: EXECUTE_TOOL_NAME, stopping: call.stopping})}}
  const parsed = ExecuteResultSchema.safeParse(exit.value)
  return parsed.success ? parsed.data : {success: false, error: {message: 'the sandbox returned an unreadable result'}}
}

const runExecute = Effect.fn('core.mcp.runProgram')(function* (
  sandbox: CodeSandbox,
  call: CallPublisher & {typescriptCode: string; report: ProgramSink},
): Effect.fn.Return<CodeExecuteResult, EvlogError> {
  const {typescriptCode} = call
  yield* call.publish(call.trace.start(call.run, EXECUTE_TOOL_NAME, {typescriptCode}))
  const children = new Map<string, ChildFailure | undefined>()
  const reported: ProgramSink = (name, value) => {
    const child = codeModeCallEvent.read(name, value)
    if (child !== null) children.set(child.callId, undefined)
    const failure = codeModeErrorEvent.read(name, value)
    if (failure && children.has(failure.callId))
      children.set(failure.callId, {
        message: failure.error,
        code: typeof failure.code === 'string' ? failure.code : undefined,
      })
    return call.report(name, value)
  }
  const exit = readHeldExit(
    yield* Effect.exit(Effect.interruptible(call.runOutside(sandbox.run(typescriptCode, reported, call.signal)))),
  )
  const result = readExecuted(exit, call)
  const typed = typedResult(result, {declaredCodes: sandbox.declaredCodes, children})
  const reply = codeExecuteReply(typed)
  yield* publishResult(call, {exit, reply})
  return typed
}, Effect.uninterruptible)

const runDirect = Effect.fn('core.mcp.runDirect')(function* (
  tool: CodeTool,
  call: CallPublisher & {input: unknown},
): Effect.fn.Return<CodeReply> {
  const {input} = call
  yield* call.publish(call.trace.start(call.run, tool.name, input))
  const exit = readHeldExit(
    yield* Effect.exit(
      Effect.interruptible(
        call.runOutside(
          Effect.scoped(Effect.flatMap(Effect.abortSignal, (signal) => tool.run(input, call.trace.callId, signal))),
        ),
      ),
    ),
  )
  const failure = {name: tool.name, stopping: call.stopping}
  const reply: CodeReply = Exit.isSuccess(exit)
    ? toolValueReply(exit.value)
    : {
        content: [{type: 'text', text: cappedText(safeStringify({error: {message: readFailure(exit, failure)}}))}],
        isError: true,
      }
  yield* publishResult(call, {exit, reply})
  return reply
}, Effect.uninterruptible)

function decodeDeclaredCode(message: string, declaredCodes: ReadonlySet<string>): string | undefined {
  const candidate = DECLARED_ERROR_PREFIX.exec(message)?.[1]
  if (candidate === undefined || !declaredCodes.has(candidate)) return undefined
  return candidate
}

type ChildFailure = {message: string; code: string | undefined}

type ExecutionFrame = {
  declaredCodes: ReadonlySet<string>
  children: ReadonlyMap<string, ChildFailure | undefined>
}

function childCode(frame: ExecutionFrame, message: string): string | undefined {
  let matched: string | undefined
  for (const failure of frame.children.values()) {
    if (failure?.message !== message) continue
    if (failure.code === undefined) return undefined
    if (matched !== undefined && matched !== failure.code) return undefined
    matched = failure.code
  }
  return matched
}

function executeError(result: ExecuteResult, frame: ExecutionFrame): CodeExecuteError {
  const message = result.error?.message ?? 'execution failed'
  const reported = result.error?.name === 'Error' ? childCode(frame, message) : undefined
  if (reported !== undefined) return {code: reported, message}
  const code = decodeDeclaredCode(message, frame.declaredCodes)
  return {
    message,
    ...(result.error?.name === undefined ? {} : {name: result.error.name}),
    ...(code === undefined ? {} : {code}),
  }
}

function typedResult(result: ExecuteResult, frame: ExecutionFrame): CodeExecuteResult {
  const calls = [...frame.children.keys()]
  const logs = cappedLogs(result.logs ?? [])
  const files = result.files === undefined ? {} : {files: result.files}
  if (result.success) return {ok: true, result: cappedValue(result.result), logs, ...files, calls}
  const error = executeError(result, frame)
  return {ok: false, error: {...error, message: cappedText(error.message)}, logs, ...files, calls}
}

function cappedLogs(logs: string[]): string[] {
  const body = safeStringify(logs)
  const capped = cappedText(body)
  return capped === body ? logs : [capped]
}
