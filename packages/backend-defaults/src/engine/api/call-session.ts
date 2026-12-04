import type {Origin as ToolOrigin} from '@conciv/protocol/schema/tool'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {ChatEventType, type ChatEvent} from '@conciv/types/chat-event-types'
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
  type EngineStaleness,
} from '@conciv/protocol'
import type {HarnessSessionId, SessionId} from '@conciv/types/chat-types'
import {EXECUTE_TOOL_NAME, ExecuteResultSchema, type ExecuteResult} from '@conciv/protocol/execute-schemas'
import {aiErrors} from '@conciv/errors'
import type {SessionScope} from '../runtime/scope-types.js'
import type {EngineRuntime} from '../lib/logging.js'
import type {ChatPlane, CodeCapability, CodeRunner, CodeSandbox, CodeTool, ToolCatalog} from '../../backend-defaults.js'
import {handedOffReply, waitedReply, type CodeModeJob, type CodeModeWait} from '../../code-mode-job.js'
import type {callTrace} from './call-trace.js'
import type {TabRow} from './tab-rows.js'

export type CallDeps = {
  codeRunner: (
    sessionId: SessionId,
    publish: (chunk: ChatEvent) => void,
    origin: ToolOrigin,
    capabilities?: readonly CodeCapability[],
  ) => Promise<CodeRunner | null>
  outsideCapabilities: (sessionId: SessionId) => Promise<CodeCapability[]>
  catalog: () => Promise<ToolCatalog>
  driving: ChatPlane['driving']
  sessionFor: (header: SessionId | null, nativeId: HarnessSessionId | null) => Promise<SessionScope>
  forSession: (sessionId: SessionId) => SessionScope
  tabOpen: (sessionId: SessionId) => Promise<boolean>
  tabRows: (only: SessionId | undefined) => Promise<TabRow[]>
  admitOutside: (scope: SessionScope, client: string | null, signal: AbortSignal) => Promise<string | null>
  hubRefusal: (client: string | null) => Promise<string | null>
  staleness: () => Promise<EngineStaleness>
  runtime: EngineRuntime
  ids: Maker
  codeModeJob: CodeModeJob
  codeModeWait: CodeModeWait
}

type CallTrace = ReturnType<typeof callTrace>

export type CallRequest = {
  header: SessionId | null
  nativeId: HarnessSessionId | null
  trace: CallTrace
  signal: AbortSignal
}

export type CallSession = {scope: SessionScope; tab: SessionId | null; outside: boolean}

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
  children: () => string[]
}

type Refusal = (signal: AbortSignal) => Promise<string | null>

type Admission = {session: Refusal; caller: Refusal}

type CodeExecuteError = Extract<CodeExecuteResult, {ok: false}>['error']

const DECLARED_ERROR_PREFIX = /^((?:[a-z][a-z0-9-]*\.)*[A-Z][A-Z0-9_]+): /

export async function callSession(
  deps: CallDeps,
  tab: SessionId | undefined,
  request: CallRequest,
): Promise<CallSession> {
  if (tab !== undefined) {
    if (!(await deps.tabOpen(tab))) throw aiErrors.TAB_NOT_OPEN({tab})
    return {scope: deps.forSession(tab), tab, outside: false}
  }
  const outside = request.trace.hub !== null && request.header === null && request.nativeId === null
  return {scope: await deps.sessionFor(request.header, request.nativeId), tab: null, outside}
}

export async function runInSession(
  deps: CallDeps,
  session: CallSession,
  request: CallRequest,
  run: (code: CodeSession) => Promise<CodeReply>,
): Promise<CodeReply> {
  const admit: Admission = {
    session: (signal) => sessionRefusal(deps, session, request, signal),
    caller: () => callerRefusal(deps, request),
  }
  return run(await openCodeSession(deps, session, request, admit))
}

export function failedReply(error: unknown): CodeReply {
  return {content: [{type: 'text', text: error instanceof Error ? error.message : String(error)}], isError: true}
}

export function callerRefusal(deps: CallDeps, request: CallRequest): Promise<string | null> {
  const origin = request.trace.hub
  return origin === null ? Promise.resolve(null) : deps.hubRefusal(origin.client)
}

async function sessionRefusal(
  deps: CallDeps,
  session: CallSession,
  request: CallRequest,
  signal: AbortSignal,
): Promise<string | null> {
  const origin = request.trace.hub
  const refusal = await callerRefusal(deps, request)
  if (origin === null || refusal !== null || session.outside) return refusal
  return (await deps.admitOutside(session.scope, origin.client, signal)) ?? (await deps.hubRefusal(origin.client))
}

async function admitted(refusal: Refusal, signal: AbortSignal, run: () => Promise<CodeReply>): Promise<CodeReply> {
  const refused = await refusal(signal)
  if (refused === null) return run()
  return {content: [{type: 'text', text: refused}], isError: true}
}

async function openCodeSession(
  deps: CallDeps,
  session: CallSession,
  request: CallRequest,
  admit: Admission,
): Promise<CodeSession> {
  const {scope, tab} = session
  const hub = request.trace.hub !== null
  const origin = hub ? 'hub' : 'mcp'
  const run = {threadId: scope.id, live: await scope.run.live()}
  const mirror = request.trace.mirror(run, {
    publish: scope.stream.publish,
    record: scope.run.record,
    driving: () => deps.driving(scope.id),
    runtime: deps.runtime,
  })
  const childStarts = new Map<string, number>()
  const timed = (chunk: ChatEvent): ChatEvent => {
    if (chunk.type === ChatEventType.TOOL_CALL_START) {
      const start = Date.now()
      childStarts.set(chunk.toolCallId, start)
      return {...chunk, metadata: {...chunk.metadata, time: {start}}}
    }
    if (chunk.type !== ChatEventType.TOOL_CALL_RESULT) return chunk
    const start = childStarts.get(chunk.toolCallId)
    const time = start === undefined ? {end: Date.now()} : {start, end: Date.now()}
    return {...chunk, metadata: {...chunk.metadata, time}}
  }
  const publish = (chunk: ChatEvent): void => {
    void mirror.publish([request.trace.mark(timed(chunk))])
  }
  const capabilities = session.outside ? await deps.outsideCapabilities(scope.id) : undefined
  const runner = await deps.codeRunner(scope.id, publish, origin, capabilities)
  const calls: CallPublisher = {
    publish: mirror.publish,
    settle: mirror.settle,
    trace: request.trace,
    run,
    signal: request.signal,
    children: () => [...childStarts.keys()],
  }
  const missing = (name: string): CodeReply => failedReply(aiErrors.TOOL_NOT_IN_SESSION({name, session: scope.id}))
  const sandbox = runner?.code ?? null
  const callId = request.trace.callId
  return {
    execute: async (typescriptCode) => {
      if (sandbox === null) return missing(EXECUTE_TOOL_NAME)
      const result = await deps.codeModeJob<CodeExecuteResult>({
        sessionID: scope.id,
        origin,
        callId,
        signal: request.signal,
        run: async (signal) => {
          const refused = await admit.session(signal)
          if (refused !== null) return {ok: false, error: {message: refused}, logs: [], calls: []}
          return runExecute(sandbox, typescriptCode, {...calls, signal})
        },
        outcome: (done) => ({text: replyText(codeExecuteReply(done)), failed: !done.ok}),
        handedOff: (id) => ({ok: true, result: handedOffReply(id, tab), logs: [], calls: [callId]}),
        stopped: () => ({
          ok: false,
          error: {message: aiErrors.TOOL_STOPPED({name: EXECUTE_TOOL_NAME}).message},
          logs: [],
          calls: [callId],
        }),
      })
      return codeExecuteReply(result)
    },
    discover: (toolNames) =>
      admitted(admit.session, request.signal, async () => {
        const discover = sandbox?.discover ?? null
        if (discover === null) return missing('discover_tools')
        return codeDiscoverReply({tools: cappedValue(await discover.run(toolNames))})
      }),
    direct: (name, input) =>
      admitted(admit.session, request.signal, async () => {
        const tool = runner?.direct.find((candidate) => candidate.name === name)
        if (tool === undefined) return missing(name)
        return runDirect(tool, input, calls)
      }),
    wait: (jobs) =>
      admitted(admit.caller, request.signal, async () => {
        const waited = cappedValue(waitedReply(await deps.codeModeWait(scope.id, jobs, origin), tab))
        return {content: [{type: 'text', text: safeStringify(waited)}]}
      }),
  }
}

function replyText(reply: CodeReply): string {
  return reply.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
}

async function publishResult(calls: CallPublisher, reply: CodeReply): Promise<void> {
  await calls.publish(calls.trace.result(calls.run, replyText(reply), reply.isError === true))
  await calls.settle()
}

async function runExecute(
  sandbox: CodeSandbox,
  typescriptCode: string,
  calls: CallPublisher,
): Promise<CodeExecuteResult> {
  await calls.publish(calls.trace.start(calls.run, EXECUTE_TOOL_NAME, {typescriptCode}))
  const raw = await sandbox
    .run(typescriptCode, calls.trace.callId, calls.signal)
    .catch((error: unknown) => ({success: false, error: {message: failureText(error)}}))
  const parsed = ExecuteResultSchema.safeParse(raw)
  const result = parsed.success
    ? parsed.data
    : {success: false, error: {message: 'the sandbox returned an unreadable result'}}
  const typed = typedResult(result, sandbox.declaredCodes, calls.children())
  await publishResult(calls, codeExecuteReply(typed))
  return typed
}

async function runDirect(tool: CodeTool, input: unknown, calls: CallPublisher): Promise<CodeReply> {
  await calls.publish(calls.trace.start(calls.run, tool.name, input))
  const reply: CodeReply = await tool.run(input, calls.trace.callId, calls.signal).then(
    (value) => toolValueReply(value),
    (error: unknown) => ({
      content: [{type: 'text', text: cappedText(safeStringify({error: {message: failureText(error)}}))}],
      isError: true,
    }),
  )
  await publishResult(calls, reply)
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
