import type {Origin as ToolOrigin} from '@conciv/protocol/schema/tool'
import {Effect} from 'effect'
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
  type Project,
  type SessionMeta,
} from '@conciv/protocol'
import type {BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import {HTTPException} from 'hono/http-exception'
import {
  CONCIV_CLAUDE_SESSION_HEADER,
  CONCIV_SESSION_HEADER,
  isHarnessSessionId,
  isSessionId,
  SessionId,
  type HarnessSessionId,
} from '@conciv/types/chat-types'
import type {SessionScope} from '../runtime/scope-types.js'
import type {EngineRuntime} from '../lib/logging.js'
import corePackage from '../../../package.json' with {type: 'json'}
import type {ChatPlane, CodeCapability, CodeRunner, CodeSandbox, CodeTool} from '../../backend-defaults.js'
import {createMCPServer} from '../../ai.js'
import {CodeModeCatalog, CodeModeInstructions} from '../../backend-defaults.js'
import {loopbackHostAllowlist} from '../lib/cors.js'
import {callTrace} from './call-trace.js'
import {
  handedOffReply,
  handedOffText,
  waitedReply,
  WaitJobsInputSchema,
  WAIT_JOBS_DESCRIPTION,
  type CodeModeJob,
  type CodeModeWait,
} from '../../code-mode-job.js'
import {
  DISCOVER_TOOL_NAME,
  EXECUTE_TOOL_NAME,
  ExecuteInputSchema,
  ExecuteResultSchema,
  LIST_TABS_TOOL_NAME,
  WAIT_JOBS_TOOL_NAME,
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

const DiscoverInputSchema = z.object({toolNames: z.array(z.string())})

const TabInputSchema = SessionId.optional().describe(
  "The conciv tab this call acts on. List the open tabs with list_tabs, match the user's words against project, branch, root, href, pageTitle and sessionTitle, then pass that tab's id as tab on every execute_typescript, discover_tools and wait_jobs call.",
)

const TabbedDiscoverInputSchema = DiscoverInputSchema.extend({tab: TabInputSchema})

const TabbedExecuteInputSchema = ExecuteInputSchema.extend({tab: TabInputSchema})

const TabbedWaitJobsInputSchema = WaitJobsInputSchema.extend({tab: TabInputSchema})

const ListTabsInputSchema = z.object({
  tab: SessionId.optional().describe('Only this tab, when it is open on this dev server.'),
})

const LIST_TABS_DESCRIPTION =
  'List the open conciv tabs of every running conciv dev server on this machine. conciv tabs are live web pages running the conciv widget. When the user refers to a conciv tab, session or page in words, call list_tabs and match their words against project, branch, root, href, pageTitle and sessionTitle. If exactly one tab matches, use it and tell the user which one you picked (project, branch, URL). If more than one matches, do not guess: ask the user which one, naming the field that differs. Prefer a tab whose state is visible only when the user says "this one" or "the one I have open". If none match, say so and list what is open. Then pass the id of that tab as tab on every execute_typescript, discover_tools and wait_jobs call, and follow the instructions its row carries. When a session has more than one browser tab (browserTabs lists each with its href), calls go to the one focused last, which is the first listed; tell the user which one (href). A call into a tab waits until the user approves it in that tab; one still waiting after 10 seconds answers with its job id, and wait_jobs with that job and the same tab returns its result. If a call says the user denied you access, stop and tell the user, do not retry. If a call says the tab is not open, call list_tabs again. Dev servers that did not answer are listed under unreachable.'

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
}

function replyText(reply: CodeReply): string {
  return reply.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
}

async function publishResult(calls: CallPublisher, reply: CodeReply): Promise<void> {
  await calls.publish(calls.trace.result(calls.run, replyText(reply), reply.isError === true))
  await calls.settle()
}

async function runExecute(
  runner: CodeSandbox,
  typescriptCode: string,
  calls: CallPublisher,
): Promise<CodeExecuteResult> {
  await calls.publish(calls.trace.start(calls.run, EXECUTE_TOOL_NAME, {typescriptCode}))
  const raw = await runner
    .run(typescriptCode, calls.trace.callId, calls.signal)
    .catch((error: unknown) => ({success: false, error: {message: failureText(error)}}))
  const parsed = ExecuteResultSchema.safeParse(raw)
  const result = parsed.success
    ? parsed.data
    : {success: false, error: {message: 'the sandbox returned an unreadable result'}}
  const typed = typedResult(result, runner.declaredCodes, calls.children())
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
  tabRows: (tab: SessionId | undefined) => Promise<TabRow[]>
  staleness: () => Promise<EngineStaleness>
  runtime: EngineRuntime
  ids: Maker
  codeModeJob: CodeModeJob
  codeModeWait: CodeModeWait
}

export type McpVars = {mcp: McpDeps}

function gated<Args, Result>(admit: (args: Args) => Promise<string | null>, run: (args: Args) => Promise<Result>) {
  return async (args: Args): Promise<Result | CodeReply> => {
    const refusal = await admit(args)
    if (refusal === null) return run(args)
    return {content: [{type: 'text', text: refusal}], isError: true}
  }
}

type CodeCaller = {
  trace: CallTrace
  outside: boolean
  signal: AbortSignal
  tab?: SessionId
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
          result: hub ? handedOffText(id) : handedOffReply(id, caller.tab),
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

async function codeSandboxFor(
  deps: McpDeps,
  tab: SessionId,
  caller: Omit<CodeCaller, 'outside' | 'tab'>,
): Promise<CodeSandboxSession> {
  const scope = await deps.resolveSession(tab, null)
  const code = await openCodeSession(deps, scope, {...caller, outside: false, tab})
  if (code === null || code.sandbox === null) throw engineErrors.NO_CODE_MODE()
  return code.sandbox
}

function cappedLogs(logs: string[]): string[] {
  const body = safeStringify(logs)
  const capped = cappedText(body)
  return capped === body ? logs : [capped]
}

type TabState = 'visible' | 'hidden'

export type TabRow = {
  tab: SessionId
  project?: string
  branch?: string
  root: string
  href?: string
  pageTitle?: string
  state?: TabState
  sessionTitle: string
  lastActive: string
  running: boolean
  harness: string
  browserTabs: Array<{id: string; href?: string; pageTitle?: string; state: TabState}>
  instructions?: string
}

export type TabReads = {
  project: () => Promise<Project>
  sessions: () => Promise<readonly SessionId[]>
  browserTabs: (sessionId: SessionId) => Promise<BrowserTabList>
  meta: (sessionId: SessionId) => Promise<SessionMeta | null>
}

export async function readTabRows(reads: TabReads, tab: SessionId | undefined): Promise<TabRow[]> {
  const [project, open] = await Promise.all([reads.project(), reads.sessions()])
  const wanted = tab === undefined ? open : open.filter((sessionId) => sessionId === tab)
  const rows = await Promise.all(wanted.map((sessionId) => readTabRow(reads, project, sessionId)))
  return rows.flat()
}

async function readTabRow(reads: TabReads, project: Project, sessionId: SessionId): Promise<TabRow[]> {
  const [meta, state] = await Promise.all([reads.meta(sessionId), reads.browserTabs(sessionId)])
  if (meta === null || meta.hidden) return []
  const browserTabs = state.tabs.map((browserTab) => ({
    id: browserTab.id,
    href: browserTab.url,
    pageTitle: browserTab.title,
    state: browserTab.visible ? ('visible' as const) : ('hidden' as const),
  }))
  const [first] = browserTabs
  return [
    {
      tab: sessionId,
      ...(project.name === null ? {} : {project: project.name}),
      ...(project.branch === null ? {} : {branch: project.branch}),
      root: project.root,
      ...(first === undefined ? {} : {href: first.href, pageTitle: first.pageTitle, state: first.state}),
      sessionTitle: meta.title,
      lastActive: new Date(meta.updatedAt).toISOString(),
      running: meta.running,
      harness: meta.harnessKind,
      browserTabs,
      ...(project.instructions === null ? {} : {instructions: project.instructions}),
    },
  ]
}

type Tabbed = {tab?: string | undefined}

function parseTab(args: Tabbed): SessionId | undefined {
  return args.tab === undefined ? undefined : SessionId.parse(args.tab)
}

async function sessionTools(deps: McpDeps, scope: SessionScope, caller: CodeCaller) {
  const origin = caller.trace.hub
  const into = async (tab: SessionId | undefined) =>
    tab === undefined ? {scope, outside: caller.outside} : {scope: await deps.resolveSession(tab, null), outside: false}
  const admitInto = async (tab: SessionId | undefined, signal: AbortSignal): Promise<string | null> => {
    if (origin === null) return null
    const refusal = await deps.hubRefusal(origin.client)
    const target = await into(tab)
    if (refusal !== null || target.outside) return refusal
    return (await deps.admitOutside(target.scope, origin.client, signal)) ?? (await deps.hubRefusal(origin.client))
  }
  const admit = (args: Tabbed): Promise<string | null> => admitInto(parseTab(args), caller.signal)
  const refuseDisconnected = async (): Promise<string | null> =>
    origin === null ? null : deps.hubRefusal(origin.client)
  const admittedInJob = (tab: SessionId | undefined) => async (signal: AbortSignal) => {
    const refusal = await admitInto(tab, signal)
    if (refusal !== null) throw engineErrors.APPROVAL_DENIED({message: refusal})
  }
  const listTabs =
    origin === null
      ? []
      : [
          defineTool({
            name: LIST_TABS_TOOL_NAME,
            description: LIST_TABS_DESCRIPTION,
            inputSchema: ListTabsInputSchema,
          }).server(
            gated(refuseDisconnected, async (args): Promise<{tabs: TabRow[]} | CodeReply> => {
              const tabs = await deps.tabRows(parseTab(args))
              if (args.tab === undefined || tabs.length > 0) return {tabs}
              return {content: [{type: 'text', text: engineErrors.UNAVAILABLE().message}], isError: true}
            }),
          ),
        ]
  const code = await openCodeSession(deps, scope, {...caller, admit: admittedInJob(undefined)})
  if (code === null) {
    deps.runtime.runFork(
      Effect.logError('[mcp] no code runner for this session; the outside agent gets no code tools', {
        sessionId: scope.id,
      }),
    )
    return listTabs
  }
  const sandbox = code.sandbox
  const discover = code.runner.code?.discover ?? null
  const sandboxFor = async (open: CodeSandboxSession, tab: SessionId | undefined): Promise<CodeSandboxSession> =>
    tab === undefined
      ? open
      : codeSandboxFor(deps, tab, {trace: caller.trace, signal: caller.signal, admit: admittedInJob(tab)})
  const discoverTools =
    sandbox === null || discover === null
      ? []
      : [
          defineTool({
            name: DISCOVER_TOOL_NAME,
            description: discover.description,
            inputSchema: TabbedDiscoverInputSchema,
          }).server(
            gated(admit, async (args: z.input<typeof TabbedDiscoverInputSchema>) =>
              codeDiscoverReply(await (await sandboxFor(sandbox, parseTab(args))).discover(args.toolNames)),
            ),
          ),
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
            inputSchema: TabbedExecuteInputSchema,
          }).server(
            gated(refuseDisconnected, async (args) => {
              try {
                return (await (await sandboxFor(sandbox, parseTab(args))).execute(args.typescriptCode)).reply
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
            inputSchema: TabbedWaitJobsInputSchema,
          }).server(
            gated(refuseDisconnected, async (args) => {
              const tab = parseTab(args)
              const waited = await deps.codeModeWait(tab ?? scope.id, args.jobs)
              return {content: [{type: 'text', text: safeStringify(cappedValue(waitedReply(waited, tab)))}]}
            }),
          ),
        ]
  return [...listTabs, ...discoverTools, ...directTools, ...executeTools, ...waitTools]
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
