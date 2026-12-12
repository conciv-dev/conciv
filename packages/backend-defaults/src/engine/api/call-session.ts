import type {Caller} from '@conciv/protocol/schema/tool'
import {Cause, Effect, Exit} from 'effect'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {codeModeActivity, codeModeCallEvent, codeModeRowId, type ChatEvent} from '@conciv/types/chat-event-types'
import {
  cappedText,
  cappedValue,
  codeDiscoverReply,
  codeExecuteReply,
  failureText,
  safeStringify,
  toolValueReply,
  type CodeExecuteResult,
  type CodeReply,
} from '@conciv/protocol'
import type {HarnessSessionId, SessionId} from '@conciv/types/chat-types'
import type {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {EXECUTE_TOOL_NAME, ExecuteResultSchema, type ExecuteResult} from '@conciv/protocol/execute-schemas'
import {aiErrors, declaredText} from '@conciv/errors'
import {EvlogError} from 'evlog'
import type {SessionScope} from '../runtime/scope-types.js'
import type {EngineRuntime} from '../lib/logging.js'
import type {RequestUnit} from '@internal/log/server'
import {
  CodeModeCatalog,
  type ChatPlane,
  type CodeCapability,
  type CodeRunner,
  type CodeSandbox,
  type CodeTool,
  type ToolCatalog,
  type UnavailableTool,
} from '../../index.js'
import {
  handedOffReply,
  waitedReply,
  type CodeModeJob,
  type CodeModeWait,
  type ProgramEmit,
  type ProgramSink,
} from '../../code-mode-job.js'
import type {callTrace, CallEnd} from './call-trace.js'
import {runOutsideCall, type OutsideCalls} from '../runtime/outside-calls.js'
import type {SignIn, TabRow} from './tab-rows.js'

export type CallDeps = {
  codeRunner: (
    sessionId: SessionId,
    publish: (chunk: ChatEvent) => void,
    caller: Caller,
    capabilities?: readonly CodeCapability[],
  ) => Promise<CodeRunner | null>
  outsideCapabilities: (sessionId: SessionId) => Promise<CodeCapability[]>
  catalog: () => Promise<ToolCatalog>
  unavailable: (tool: UnavailableTool) => void
  driving: ChatPlane['driving']
  sessionFor: (header: SessionId | null, nativeId: HarnessSessionId | null) => Promise<SessionScope>
  forSession: (sessionId: SessionId) => SessionScope
  tabRows: (only: BrowserTabId | undefined) => Promise<TabRow[]>
  signIn: () => SignIn
  admitOutside: (scope: SessionScope, client: string | null, signal: AbortSignal) => Promise<string | null>
  hubRefusal: (client: string | null) => Promise<string | null>
  runtime: EngineRuntime
  requestUnit: RequestUnit
  ids: Maker
  codeModeJob: CodeModeJob
  codeModeWait: CodeModeWait
  outsideCalls: OutsideCalls
}

type CallTrace = ReturnType<typeof callTrace>

export type CallRequest = {
  header: SessionId | null
  nativeId: HarnessSessionId | null
  trace: CallTrace
  signal: AbortSignal
}

export type CallKind = 'act' | 'read'

export type Admitted = {
  scope: SessionScope
  tab: BrowserTabId | null
  jobsIn: SessionId | null
  outside: boolean
  allow: (signal: AbortSignal) => Promise<string | null>
}

export type CodeSession = {
  execute: (typescriptCode: string) => Promise<CodeReply>
  discover: (toolNames: string[]) => Promise<CodeReply>
  direct: (name: string, input: unknown) => Promise<CodeReply>
  wait: (jobs: readonly string[] | undefined) => Promise<CodeReply>
}

type CallPublisher = {
  publish: (chunks: readonly ChatEvent[]) => Promise<void>
  settle: () => Promise<void>
  trace: CallTrace
  run: {threadId: string; live: boolean}
  signal: AbortSignal
  runOutside: <A, E>(call: Effect.Effect<A, E>, signal: AbortSignal) => Promise<Exit.Exit<A, E>>
}

type CodeExecuteError = Extract<CodeExecuteResult, {ok: false}>['error']

const DECLARED_ERROR_PREFIX = /^((?:[a-z][a-z0-9-]*\.)*[A-Z][A-Z0-9_]+): /

function allowed(): Promise<string | null> {
  return Promise.resolve(null)
}

export function admitCaller(deps: CallDeps, request: CallRequest): Promise<string | null> {
  const origin = request.trace.hub
  return origin === null ? Promise.resolve(null) : deps.hubRefusal(origin.client)
}

export async function admit(
  deps: CallDeps,
  request: CallRequest,
  tab: BrowserTabId | undefined,
  kind: CallKind,
): Promise<Admitted | string> {
  const refused = await admitCaller(deps, request)
  if (refused !== null) return refused
  const hub = request.trace.hub
  if (hub !== null) return admitHub(deps, hub.client, request.nativeId, tab, kind)
  if (request.header !== null || request.nativeId !== null) {
    const scope = await deps.sessionFor(request.header, request.nativeId)
    if (tab !== undefined && (await tabSession(deps, tab)) !== scope.id)
      return declaredText(aiErrors.TAB_NOT_YOURS({tab}))
    return {scope, tab: tab ?? null, jobsIn: scope.id, outside: false, allow: allowed}
  }
  if (tab !== undefined) return declaredText(aiErrors.TAB_NOT_YOURS({tab}))
  const scope = await deps.sessionFor(null, null)
  return {scope, tab: null, jobsIn: scope.id, outside: false, allow: allowed}
}

async function tabSession(deps: CallDeps, tab: BrowserTabId): Promise<SessionId | null> {
  const [row] = await deps.tabRows(tab)
  return row === undefined || row.state === 'unauthorized' ? null : row.session
}

type TabPlace = {session: SessionId; refused: null} | {session: null; refused: string}

async function tabPlace(deps: CallDeps, tab: BrowserTabId, kind: CallKind): Promise<TabPlace> {
  const [row] = await deps.tabRows(tab)
  const refuse = (refused: string): TabPlace => ({session: null, refused})
  if (row === undefined) return refuse(declaredText(aiErrors.TAB_NOT_OPEN({tab})))
  if (row.state === 'unauthorized')
    return refuse(declaredText(aiErrors.TAB_NOT_AUTHORIZED({tab, href: row.href, authorize: row.authorize})))
  if (row.state === 'closed' && kind === 'act')
    return refuse(declaredText(aiErrors.TAB_CLOSED({tab, closedAt: row.closedAt})))
  return {session: row.session, refused: null}
}

async function admitHub(
  deps: CallDeps,
  client: string | null,
  nativeId: HarnessSessionId | null,
  tab: BrowserTabId | undefined,
  kind: CallKind,
): Promise<Admitted | string> {
  if (tab === undefined) {
    const scope = await deps.sessionFor(null, nativeId)
    return {scope, tab: null, jobsIn: scope.id, outside: true, allow: allowed}
  }
  const place = await tabPlace(deps, tab, kind)
  if (place.session === null) return place.refused
  const scope = deps.forSession(place.session)
  const allow = async (signal: AbortSignal) =>
    (await deps.admitOutside(scope, client, signal)) ?? (await deps.hubRefusal(client))
  return {scope, tab, jobsIn: null, outside: false, allow: kind === 'act' ? allow : allowed}
}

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

async function allowedRun(admitted: Admitted, signal: AbortSignal, run: () => Promise<CodeReply>): Promise<CodeReply> {
  const refused = await admitted.allow(signal)
  return refused === null ? run() : refusedReply(refused)
}

export async function openCodeSession(deps: CallDeps, admitted: Admitted, request: CallRequest): Promise<CodeSession> {
  const {scope, tab} = admitted
  const hub = request.trace.hub
  const caller: Caller =
    hub === null
      ? {origin: 'mcp', client: null, clientSession: null}
      : {origin: 'hub', client: hub.client, clientSession: request.nativeId}
  const run = {threadId: scope.id, live: await scope.run.live()}
  const mirror = request.trace.mirror(run, {
    publish: scope.stream.publish,
    record: scope.run.record,
    driving: () => deps.driving(scope.id),
    runtime: deps.runtime,
  })
  const publish = (chunk: ChatEvent): void => {
    void mirror.publish([request.trace.mark(chunk)])
  }
  const emit: ProgramEmit = (program) => {
    void mirror.show([codeModeActivity.snapshot(codeModeRowId(program.job), program)])
  }
  const capabilities = admitted.outside ? await deps.outsideCapabilities(scope.id) : undefined
  const runner = await deps.codeRunner(scope.id, publish, caller, capabilities)
  const calls: CallPublisher = {
    publish: mirror.publish,
    settle: mirror.settle,
    trace: request.trace,
    run,
    signal: request.signal,
    runOutside: (call, signal) =>
      runOutsideCall(
        deps.runtime,
        deps.outsideCalls,
        {sessionId: scope.id, callId: request.trace.callId, running: request.trace.running},
        call,
        signal,
      ),
  }
  const missing = (name: string): CodeReply => failedReply(aiErrors.TOOL_NOT_IN_SESSION({name, session: scope.id}))
  const sandbox = runner?.code ?? null
  const callId = request.trace.callId
  return {
    execute: async (typescriptCode) => {
      if (sandbox === null) return missing(EXECUTE_TOOL_NAME)
      const result = await deps.codeModeJob<CodeExecuteResult>({
        sessionID: scope.id,
        caller,
        callId,
        signal: request.signal,
        run: async (signal, report) => {
          const refused = await admitted.allow(signal)
          if (refused !== null) return {ok: false, error: {message: refused}, logs: [], calls: []}
          return runExecute(sandbox, typescriptCode, {...calls, signal}, report)
        },
        outcome: (done) => ({text: replyText(codeExecuteReply(done)), failed: !done.ok}),
        handedOff: (id) => ({ok: true, result: handedOffReply(id, tab), logs: [], calls: [callId]}),
        stopped: () => ({
          ok: false,
          error: {message: aiErrors.TOOL_STOPPED({name: EXECUTE_TOOL_NAME}).message},
          logs: [],
          calls: [callId],
        }),
        named: (done) => done,
        emit,
      })
      return codeExecuteReply(result)
    },
    discover: (toolNames) =>
      allowedRun(admitted, request.signal, async () => {
        if (toolNames.length === 0 && sandbox !== null) return listedReply(sandbox)
        const discover = sandbox?.discover ?? null
        const {asked, told} = splitUnavailable(runner, toolNames)
        if (asked.length === 0 && told.length > 0)
          return {content: [{type: 'text', text: safeStringify({unavailable: told})}]}
        if (discover === null) return missing('discover_tools')
        const reply = codeDiscoverReply({tools: cappedValue(await discover.run(asked))})
        if (told.length === 0) return reply
        return {...reply, content: [...reply.content, {type: 'text', text: safeStringify({unavailable: told})}]}
      }),
    direct: (name, input) =>
      allowedRun(admitted, request.signal, async () => {
        const tool = runner?.direct.find((candidate) => candidate.name === name)
        const unavailable = runner?.unavailable.find((candidate) => candidate.name === name)
        if (unavailable !== undefined) return refusedReply(declaredText(unavailable.error))
        if (tool === undefined) return missing(name)
        return runDirect(tool, input, calls)
      }),
    wait: async (jobs) => {
      const waited = cappedValue(waitedReply(await deps.codeModeWait(admitted.jobsIn, jobs, caller, emit), tab))
      return {content: [{type: 'text', text: safeStringify(waited)}]}
    },
  }
}

function replyText(reply: CodeReply): string {
  return reply.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
}

function readCallEnd(exit: Exit.Exit<unknown, unknown>, reply: CodeReply): CallEnd {
  if (Exit.hasInterrupts(exit)) return 'aborted'
  return reply.isError === true ? 'failed' : 'completed'
}

async function publishResult(calls: CallPublisher, reply: CodeReply, ended: CallEnd): Promise<void> {
  await calls.publish(calls.trace.result(calls.run, replyText(reply), ended))
  await calls.settle()
}

function stoppedText(name: string): string {
  return aiErrors.TOOL_STOPPED({name}).message
}

function readFailure(exit: Exit.Exit<unknown, unknown>, name: string): string {
  if (Exit.isSuccess(exit)) return ''
  if (Exit.hasInterrupts(exit)) return stoppedText(name)
  const failure = Cause.squash(exit.cause)
  return EvlogError.isEvlogError(failure) ? failure.message : failureText(failure)
}

function readExecuted(exit: Exit.Exit<unknown, unknown>): ExecuteResult {
  if (Exit.isFailure(exit)) return {success: false, error: {message: readFailure(exit, EXECUTE_TOOL_NAME)}}
  const parsed = ExecuteResultSchema.safeParse(exit.value)
  return parsed.success ? parsed.data : {success: false, error: {message: 'the sandbox returned an unreadable result'}}
}

async function runExecute(
  sandbox: CodeSandbox,
  typescriptCode: string,
  calls: CallPublisher,
  report: ProgramSink,
): Promise<CodeExecuteResult> {
  await calls.publish(calls.trace.start(calls.run, EXECUTE_TOOL_NAME, {typescriptCode}))
  const children: string[] = []
  const reported: ProgramSink = (name, value) => {
    const call = codeModeCallEvent.read(name, value)
    if (call !== null) children.push(call.callId)
    return report(name, value)
  }
  const exit = await calls.runOutside(
    Effect.tryPromise({
      try: (signal) => sandbox.run(typescriptCode, reported, signal),
      catch: (error) => error,
    }),
    calls.signal,
  )
  const typed = typedResult(readExecuted(exit), sandbox.declaredCodes, children)
  const reply = codeExecuteReply(typed)
  await publishResult(calls, reply, readCallEnd(exit, reply))
  return typed
}

async function runDirect(tool: CodeTool, input: unknown, calls: CallPublisher): Promise<CodeReply> {
  await calls.publish(calls.trace.start(calls.run, tool.name, input))
  const exit = await calls.runOutside(
    Effect.tryPromise({try: (signal) => tool.run(input, calls.trace.callId, signal), catch: (error) => error}),
    calls.signal,
  )
  const reply: CodeReply = Exit.isSuccess(exit)
    ? toolValueReply(exit.value)
    : {
        content: [{type: 'text', text: cappedText(safeStringify({error: {message: readFailure(exit, tool.name)}}))}],
        isError: true,
      }
  await publishResult(calls, reply, readCallEnd(exit, reply))
  return reply
}

function decodeDeclaredCode(message: string, declaredCodes: ReadonlySet<string>): string | undefined {
  const candidate = DECLARED_ERROR_PREFIX.exec(message)?.[1]
  if (candidate === undefined || !declaredCodes.has(candidate)) return undefined
  return candidate
}

function executeError(result: ExecuteResult, declaredCodes: ReadonlySet<string>): CodeExecuteError {
  const message = result.error?.message ?? 'execution failed'
  const code = decodeDeclaredCode(message, declaredCodes)
  return {
    message,
    ...(result.error?.name === undefined ? {} : {name: result.error.name}),
    ...(code === undefined ? {} : {code}),
  }
}

function typedResult(result: ExecuteResult, declaredCodes: ReadonlySet<string>, calls: string[]): CodeExecuteResult {
  const logs = cappedLogs(result.logs ?? [])
  const files = result.files === undefined ? {} : {files: result.files}
  if (result.success) return {ok: true, result: cappedValue(result.result), logs, ...files, calls}
  const error = executeError(result, declaredCodes)
  return {ok: false, error: {...error, message: cappedText(error.message)}, logs, ...files, calls}
}

function cappedLogs(logs: string[]): string[] {
  const body = safeStringify(logs)
  const capped = cappedText(body)
  return capped === body ? logs : [capped]
}
