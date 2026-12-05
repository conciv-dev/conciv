import type {Origin as ToolOrigin} from '@conciv/protocol/schema/tool'
import {Cause, Effect, Exit} from 'effect'
import type {Maker} from '@conciv/protocol/schema/identifier'
import {Hono} from 'hono'
import {z} from 'zod'
import {defineTool} from '@conciv/types/chat-tool-types'
import {ChatEventType, type ChatEvent} from '@conciv/types/chat-event-types'
import {
  cappedText,
  cappedValue,
  codeDiscoverReply,
  codeExecuteReply,
  failureText,
  safeStringify,
  toolValueReply,
  type CodeDescriptions,
  type CodeDiscoverResult,
  type CodeExecuteResult,
  type CodeReply,
  type EngineStaleness,
} from '@conciv/protocol'
import {HTTPException} from 'hono/http-exception'
import {
  CONCIV_CLAUDE_SESSION_HEADER,
  CONCIV_SESSION_HEADER,
  isHarnessSessionId,
  isSessionId,
  type HarnessSessionId,
  type SessionId,
} from '@conciv/types/chat-types'
import type {SessionScope} from '../runtime/scope-types.js'
import type {EngineRuntime} from '../lib/logging.js'
import corePackage from '../../../package.json' with {type: 'json'}
import type {ChatPlane, CodeCapability, CodeRunner, CodeSandbox, CodeTool} from '../../backend-defaults.js'
import {createMCPServer} from '../../ai.js'
import {CodeModeCatalog, CodeModeInstructions} from '../../backend-defaults.js'
import {loopbackHostAllowlist} from '../lib/cors.js'
import {callTrace, type CallEnd} from './call-trace.js'
import {runOutsideCall, type OutsideCalls} from '../runtime/outside-calls.js'
import {
  handedOffReply,
  handedOffText,
  waitedReply,
  WaitJobsInputSchema,
  WAIT_JOBS_DESCRIPTION,
  WAIT_JOBS_TOOL_NAME,
  type CodeModeJob,
  type CodeModeWait,
} from '../../code-mode-job.js'
import {
  EXECUTE_TOOL_NAME,
  ExecuteInputSchema,
  ExecuteResultSchema,
  type ExecuteResult,
} from '@conciv/protocol/execute-schemas'
import {aiErrors, engineErrors} from '@conciv/errors'

export function sessionIdFromHeaders(headers: Headers): SessionId | null {
  const raw = headers.get(CONCIV_SESSION_HEADER)?.trim()
  if (!raw) return null
  if (!isSessionId(raw)) throw new HTTPException(400, {message: 'invalid session id (must be ours)'})
  return raw
}

export function nativeIdFromHeaders(headers: Headers): HarnessSessionId | null {
  const raw = headers.get(CONCIV_CLAUDE_SESSION_HEADER)?.trim()
  if (!raw) return null
  if (!isHarnessSessionId(raw)) throw new HTTPException(400, {message: 'invalid harness session id'})
  return raw
}

type CodeExecuteError = Extract<CodeExecuteResult, {ok: false}>['error']

const DISCOVER_TOOL_NAME = 'discover_tools'

const DiscoverInputSchema = z.object({toolNames: z.array(z.string())})

const DECLARED_ERROR_PREFIX = /^((?:[a-z][a-z0-9-]*\.)*[A-Z][A-Z0-9_]+): /

const EXECUTE_DESCRIPTION =
  'Run TypeScript in a secure sandbox wired to this project. Every capability is an async external_* function; call discover_tools first for their typed signatures. Return a value to pass results back; console.log output is captured.'

const STALE_PREFIX =
  'WARNING: this engine is running outdated code. The server code on disk is newer than the running engine (rebuilt since it booted: '

const STALE_SUFFIX =
  "). Restart the dev server; until then the capabilities listed here can differ from the project's current code.\n\n"

function stalenessNotice(staleness: EngineStaleness, room: number): string {
  if (!staleness.stale) return ''
  const changed = fittedList(staleness.changed, room - STALE_PREFIX.length - STALE_SUFFIX.length)
  return `${STALE_PREFIX}${changed}${STALE_SUFFIX}`
}

const SANDBOX_RULES = `Rules of the sandbox:
- A capability's declared error code arrives as a "CODE: message" prefix on the thrown error's message (typed error objects do not survive the isolate boundary).
- Each execution is isolated: no state, imports, network, or file system carry over between calls.
- Oversized results are truncated to an envelope carrying the reason and a head sample; return less data instead of retrying.`

const DESCRIPTION_BUDGET_CHARS = 4096

const NAME_SEPARATOR = ', '

const LISTED_CHARACTERS_PER_TOKEN = 5

function executeDescription(runner: CodeSandbox, staleness: EngineStaleness): string {
  const rest = `${EXECUTE_DESCRIPTION}\n\n${SANDBOX_RULES}\n\n`
  const floor = CodeModeCatalog.summarize(runner.inventory, {budget: 0})
  const floorText = CodeModeInstructions.render(floor)
  const head = `${stalenessNotice(staleness, DESCRIPTION_BUDGET_CHARS - rest.length - floorText.length)}${rest}`
  const spare = Math.floor((DESCRIPTION_BUDGET_CHARS - head.length - floorText.length) / LISTED_CHARACTERS_PER_TOKEN)
  const budget = chargedCost(floor) + Math.max(spare, 0)
  return `${head}${CodeModeInstructions.render(CodeModeCatalog.summarize(runner.inventory, {budget}))}`
}

function chargedCost(floor: CodeModeCatalog.Summary): number {
  return floor.namespaces.reduce(
    (total, namespace) =>
      total +
      CodeModeCatalog.cost(CodeModeCatalog.namespaceLine({...namespace, entries: []})) +
      namespace.entries.reduce((sum, entry) => sum + CodeModeCatalog.cost(entry.line), 0),
    0,
  )
}

function fittedList(items: readonly string[], room: number): string {
  const pieces = items.map((item, index) => (index === 0 ? item : `${NAME_SEPARATOR}${item}`))
  const all = pieces.join('')
  if (all.length <= room) return all
  const listed = fittingCount(pieces, room - overflowTail(1, items.length).length)
  return `${pieces.slice(0, listed).join('')}${overflowTail(listed, items.length - listed)}`
}

function overflowTail(listed: number, hidden: number): string {
  return `${listed === 0 ? '' : NAME_SEPARATOR}and ${hidden} more`
}

function fittingCount(pieces: string[], room: number): number {
  return pieces.reduce(
    (fit, piece) =>
      fit.full || fit.length + piece.length > room
        ? {...fit, full: true}
        : {length: fit.length + piece.length, count: fit.count + 1, full: false},
    {length: 0, count: 0, full: false},
  ).count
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

type PublishChunks = (chunks: readonly ChatEvent[]) => Promise<void>

type CallTrace = ReturnType<typeof callTrace>

type CallPublisher = {
  publish: PublishChunks
  settle: () => Promise<void>
  trace: CallTrace
  run: {threadId: string; live: boolean}
  signal: AbortSignal
  children: () => string[]
  runOutside: <A, E>(call: Effect.Effect<A, E>, signal: AbortSignal) => Promise<Exit.Exit<A, E>>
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
  return Exit.hasInterrupts(exit) ? stoppedText(name) : failureText(Cause.squash(exit.cause))
}

function readExecuted(exit: Exit.Exit<unknown, unknown>): ExecuteResult {
  if (Exit.isFailure(exit)) return {success: false, error: {message: readFailure(exit, EXECUTE_TOOL_NAME)}}
  const parsed = ExecuteResultSchema.safeParse(exit.value)
  return parsed.success ? parsed.data : {success: false, error: {message: 'the sandbox returned an unreadable result'}}
}

async function runExecute(
  runner: CodeSandbox,
  typescriptCode: string,
  calls: CallPublisher,
): Promise<CodeExecuteResult> {
  await calls.publish(calls.trace.start(calls.run, EXECUTE_TOOL_NAME, {typescriptCode}))
  const exit = await calls.runOutside(
    Effect.tryPromise({
      try: (signal) => runner.run(typescriptCode, calls.trace.callId, signal),
      catch: (error) => error,
    }),
    calls.signal,
  )
  const typed = typedResult(readExecuted(exit), runner.declaredCodes, calls.children())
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

type McpDeps = {
  codeRunner: (
    sessionId: SessionId,
    publish: (chunk: ChatEvent) => void,
    origin: ToolOrigin,
    capabilities?: readonly CodeCapability[],
  ) => Promise<CodeRunner | null>
  outsideCapabilities: (sessionId: SessionId) => Promise<CodeCapability[]>
  driving: ChatPlane['driving']
  resolveSession: (header: SessionId | null, nativeId: HarnessSessionId | null) => Promise<SessionScope>
  admitOutside: (scope: SessionScope, client: string | null, signal: AbortSignal) => Promise<string | null>
  hubRefusal: (client: string | null) => Promise<string | null>
  staleness: () => Promise<EngineStaleness>
  runtime: EngineRuntime
  ids: Maker
  codeModeJob: CodeModeJob
  codeModeWait: CodeModeWait
  outsideCalls: OutsideCalls
}

export type McpVars = {mcp: McpDeps}

function gated<Args>(admit: () => Promise<string | null>, run: (args: Args) => Promise<CodeReply>) {
  return async (args: Args): Promise<CodeReply> => {
    const refusal = await admit()
    if (refusal === null) return run(args)
    return {content: [{type: 'text', text: refusal}], isError: true}
  }
}

type CodeCaller = {
  trace: CallTrace
  outside: boolean
  signal: AbortSignal
  admit?: (signal: AbortSignal) => Promise<void>
}

type CodeRun = {result: CodeExecuteResult; reply: CodeReply}

export type CodeSandboxSession = {
  sandbox: CodeSandbox
  describe: () => Promise<CodeDescriptions>
  execute: (typescriptCode: string) => Promise<CodeRun>
  discover: (toolNames: string[]) => Promise<CodeDiscoverResult>
}

export type CodeSession = {
  runner: CodeRunner
  sandbox: CodeSandboxSession | null
  direct: (tool: CodeTool, input: unknown) => Promise<CodeReply>
}

export async function openCodeSession(
  deps: McpDeps,
  scope: SessionScope,
  caller: CodeCaller,
): Promise<CodeSession | null> {
  const hub = caller.trace.hub !== null
  const run = {threadId: scope.id, live: await scope.run.live()}
  const mirror = caller.trace.mirror(run, {
    publish: scope.stream.publish,
    record: scope.run.record,
    driving: () => deps.driving(scope.id),
    runtime: deps.runtime,
  })
  const childStarts = new Map<string, number>()
  const timed = (chunk: ChatEvent): ChatEvent[] => {
    if (chunk.type === ChatEventType.TOOL_CALL_START) {
      const start = Date.now()
      childStarts.set(chunk.toolCallId, start)
      return [{...chunk, metadata: {...chunk.metadata, time: {start}}}]
    }
    if (chunk.type !== ChatEventType.TOOL_CALL_RESULT) return [chunk]
    const start = childStarts.get(chunk.toolCallId)
    const time = start === undefined ? {end: Date.now()} : {start, end: Date.now()}
    return [{...chunk, metadata: {...chunk.metadata, time}}]
  }
  const publish = (chunk: ChatEvent): void => {
    void mirror.publish(timed(chunk).map(caller.trace.mark))
  }
  const runner = await deps.codeRunner(
    scope.id,
    publish,
    hub ? 'hub' : 'mcp',
    hub && caller.outside ? await deps.outsideCapabilities(scope.id) : undefined,
  )
  if (runner === null) return null
  const calls: CallPublisher = {
    publish: mirror.publish,
    settle: mirror.settle,
    trace: caller.trace,
    run,
    signal: caller.signal,
    children: () => [...childStarts.keys()],
    runOutside: (call, signal) =>
      runOutsideCall(
        deps.outsideCalls,
        {sessionId: scope.id, callId: caller.trace.callId, running: caller.trace.running},
        call,
        signal,
      ),
  }
  const sandbox = (code: CodeSandbox): CodeSandboxSession => ({
    sandbox: code,
    describe: async () => ({
      execute: executeDescription(code, await deps.staleness()),
      discover: code.discover?.description ?? null,
    }),
    execute: async (typescriptCode) => {
      const result = await deps.codeModeJob<CodeExecuteResult>({
        sessionID: scope.id,
        origin: hub ? 'hub' : 'mcp',
        callId: caller.trace.callId,
        signal: caller.signal,
        run: async (signal) => {
          await caller.admit?.(signal)
          return runExecute(code, typescriptCode, {...calls, signal})
        },
        outcome: (done) => {
          const reply = codeExecuteReply(done)
          return {text: hub ? safeStringify(reply) : replyText(reply), failed: !done.ok}
        },
        handedOff: (id) => ({
          ok: true,
          result: hub ? handedOffText(id) : handedOffReply(id),
          logs: [],
          calls: [caller.trace.callId],
        }),
        stopped: () => ({
          ok: false,
          error: {message: aiErrors.TOOL_STOPPED({name: EXECUTE_TOOL_NAME}).message},
          logs: [],
          calls: [caller.trace.callId],
        }),
      })
      return {result, reply: codeExecuteReply(result)}
    },
    discover: async (toolNames) => {
      if (code.discover === null) throw engineErrors.NO_CODE_MODE({message: 'no tools to discover'})
      return {tools: cappedValue(await code.discover.run(toolNames))}
    },
  })
  return {
    runner,
    sandbox: runner.code === null ? null : sandbox(runner.code),
    direct: (tool, input) => runDirect(tool, input, calls),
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

async function sessionTools(deps: McpDeps, scope: SessionScope, caller: CodeCaller) {
  const origin = caller.trace.hub
  const admit = async (): Promise<string | null> => {
    if (origin === null) return null
    const refusal = await deps.hubRefusal(origin.client)
    if (refusal !== null || caller.outside) return refusal
    return (await deps.admitOutside(scope, origin.client, caller.signal)) ?? (await deps.hubRefusal(origin.client))
  }
  const code = await openCodeSession(deps, scope, caller)
  if (code === null) {
    deps.runtime.runFork(
      Effect.logError('[mcp] code mode is unavailable (no isolate driver or an empty registry); no tools registered', {
        sessionId: scope.id,
      }),
    )
    return []
  }
  const sandbox = code.sandbox
  const discover = code.runner.code?.discover ?? null
  const discoverTools =
    sandbox === null || discover === null
      ? []
      : [
          defineTool({
            name: DISCOVER_TOOL_NAME,
            description: discover.description,
            inputSchema: DiscoverInputSchema,
          }).server(gated(admit, async (args) => codeDiscoverReply(await sandbox.discover(args.toolNames)))),
        ]
  const directTools = code.runner.direct.map((tool) =>
    defineTool({name: tool.name, description: tool.description, inputSchema: tool.inputSchema}).server(
      gated(admit, (args) => code.direct(tool, args)),
    ),
  )
  const executeTools =
    sandbox === null
      ? []
      : [
          defineTool({
            name: EXECUTE_TOOL_NAME,
            description: (await sandbox.describe()).execute,
            inputSchema: ExecuteInputSchema,
          }).server(
            gated(admit, async (args) => {
              try {
                return (await sandbox.execute(args.typescriptCode)).reply
              } catch (error) {
                deps.runtime.runFork(
                  Effect.logError('[mcp] a tool failed outside the sandbox', {tool: EXECUTE_TOOL_NAME, error}),
                )
                throw error
              }
            }),
          ),
        ]
  const waitTools =
    sandbox === null
      ? []
      : [
          defineTool({
            name: WAIT_JOBS_TOOL_NAME,
            description: WAIT_JOBS_DESCRIPTION,
            inputSchema: WaitJobsInputSchema,
          }).server(
            gated(admit, async (args) => {
              const waited = cappedValue(waitedReply(await deps.codeModeWait(scope.id, args.jobs)))
              return {content: [{type: 'text', text: safeStringify(waited)}]}
            }),
          ),
        ]
  return [...discoverTools, ...directTools, ...executeTools, ...waitTools]
}

const app = new Hono<{Variables: McpVars}>().post('/', async (c) => {
  if (loopbackHostAllowlist(c.req.header('host') ?? null).length === 0) return c.text('forbidden host', 403)
  const header = sessionIdFromHeaders(c.req.raw.headers)
  const nativeId = nativeIdFromHeaders(c.req.raw.headers)
  const trace = callTrace((name) => c.req.raw.headers.get(name), c.var.mcp.ids)
  const scope = await c.var.mcp.resolveSession(header, nativeId)
  const caller = {
    trace,
    outside: trace.hub !== null && header === null && nativeId === null,
    signal: c.req.raw.signal,
  }
  const server = createMCPServer({
    name: 'conciv',
    version: corePackage.version,
    tools: await sessionTools(c.var.mcp, scope, caller),
    onerror: (error) => c.var.mcp.runtime.runFork(Effect.logError('[mcp] the MCP server failed', {error})),
  })
  return server.handle(c.req.raw)
})

export default app
