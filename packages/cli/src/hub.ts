import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {z} from 'zod'
import {log} from 'evlog'
import {createMCPClient, MCPConnectionError, type MCPClient} from '@tanstack/ai-mcp'
import {createMCPServer, type McpServer} from '@tanstack/ai-mcp/server'
import {serveMCPStdio} from '@tanstack/ai-mcp/server/stdio'
import {concivHome, HUB_PROTOCOL, type EngineRow} from '@conciv/home'
import {CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER, SessionId} from '@conciv/types/chat-types'
import type {InitHarnessId} from '@conciv/types/harness-types'
import cliManifest from '../package.json' with {type: 'json'}
import type {CliOutcome} from '@internal/cli-kit/envelope'
import {askAgain, homeRead, liveEngines, silence, type Checked} from './engine-read.js'
import {causeFrom, cliErrors} from '@conciv/errors'
import {failureText} from '@conciv/protocol'
import {EXECUTE_TOOL_NAME} from '@conciv/protocol/execute-schemas'

const DISCOVER_TOOL_NAME = 'discover_tools'

const LIST_TABS_TOOL_NAME = 'list_tabs'

const WAIT_JOBS_TOOL_NAME = 'wait_jobs'

const LOOPBACK_HOSTS = ['127.0.0.1', '[::1]', 'localhost']

const TASKS_EXTENSION = 'io.modelcontextprotocol/tasks'

const CLIENT_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities'

const TASK_POLL_MS = 1000

const TASK_TTL_MS = 60 * 60_000

const UNKNOWN_TASK = -32602

const TabInputSchema = SessionId.optional().describe(
  "The conciv tab this call acts on. List the open tabs with list_tabs, match the user's words against project, branch, root, href, pageTitle and sessionTitle, then pass that tab's id as tab on every execute_typescript and discover_tools call.",
)

const ExecuteInputSchema = z.object({
  typescriptCode: z
    .string()
    .describe(
      'TypeScript to run in the sandbox. Call capabilities as async sandbox functions, discover them with the `discover_tools` tool, and return a value to pass results back.',
    ),
  tab: TabInputSchema,
})

const DiscoverInputSchema = z.object({toolNames: z.array(z.string()), tab: TabInputSchema})

const ListTabsInputSchema = z.object({})

const WaitJobsInputSchema = z.object({
  tab: SessionId.describe('The tab the execute_typescript call that answered with a running script was made on.'),
})

const WAIT_JOBS_DESCRIPTION =
  'Wait up to 20 seconds for the scripts still running on a conciv tab (execute_typescript answered "Script <id> is still running", usually because the user is approving it in the tab) and return the result of each one that finished. If one is still running, call wait_jobs again with the same tab; do not run its code again. A script the user stopped in the tab returns as cancelled.'

const LIST_TABS_DESCRIPTION =
  'List the open conciv tabs of every running conciv dev server on this machine. conciv tabs are live web pages running the conciv widget. When the user refers to a conciv tab, session or page in words, call list_tabs and match their words against project, branch, root, href, pageTitle and sessionTitle. If exactly one tab matches, use it and tell the user which one you picked (project, branch, URL). If more than one matches, do not guess: ask the user which one, naming the field that differs. Prefer a tab whose state is visible only when the user says "this one" or "the one I have open". If none match, say so and list what is open. A tab\'s instructions are its project\'s rules: follow them on every call into that tab. Then pass the id of that tab as tab on every execute_typescript and discover_tools call. When a session has more than one browser tab (browserTabs lists each with its href), calls go to the one focused last, which is the first listed; tell the user which one (href). A call into a tab waits until the user approves it in that tab, and answers with a running script to fetch with wait_jobs when the approval takes long; if it says the user denied you access, stop and tell the user, do not retry. If a call says the tab is not open, call list_tabs again. Dev servers that did not answer are listed under unreachable.'

const FALLBACK_DESCRIPTIONS = {
  [EXECUTE_TOOL_NAME]: `Run TypeScript in the sandbox of a running conciv dev server. Every capability is an async external_* function. list_tabs lists the open conciv tabs (live pages running the conciv widget); pick the one the user means and pass its id as tab on every execute_typescript and discover_tools call. Return a value to pass results back.`,
  [DISCOVER_TOOL_NAME]:
    'Typed signatures for the named external_* capabilities of execute_typescript; pass the same tab as on execute_typescript.',
}

const ToolsListSchema = z.object({
  tools: z.array(z.object({name: z.string(), description: z.string().optional()}).loose()),
})

const TabsAnswerSchema = z.object({tabs: z.array(z.object({tab: SessionId}).loose())}).loose()

const ProgressMetaSchema = z.object({_meta: z.object({progressToken: z.union([z.string(), z.number()]).optional()})})

const RefusedSchema = z.union([
  z.object({cause: z.object({code: z.literal('ECONNREFUSED')})}),
  z.object({cause: z.object({cause: z.object({code: z.literal('ECONNREFUSED')})})}),
])

const UnauthorizedSchema = z.object({status: z.literal(401)})

const TasksCapableSchema = z.object({
  [CLIENT_CAPABILITIES]: z.object({extensions: z.object({[TASKS_EXTENSION]: z.unknown()})}),
})

const JobsMetaSchema = z.object({
  _meta: z.object({'conciv/jobs': z.object({running: z.array(z.string()), parts: z.number().int().min(0)})}),
})

const TaskIdParamsSchema = z.object({taskId: z.string().min(1)})

const TaskRequestSchema = z.object({params: TaskIdParamsSchema})

const TextContentSchema = z.object({content: z.array(z.object({type: z.literal('text'), text: z.string()}))})

type ToolName = keyof typeof FALLBACK_DESCRIPTIONS

type Reply = Awaited<ReturnType<MCPClient['callTool']>>

type Usable = {row: EngineRow; mcpUrl: string}

type Engines = {usable: Usable[]; unreachable: Array<{root: string; error: string}>}

type Call = {
  name: string
  args: Record<string, unknown>
  signal: AbortSignal
  progress: ((progress: Record<string, unknown>) => void) | undefined
}

type TaskAnswer = Record<string, unknown>

type JobTask =
  | {status: 'working'; tab: SessionId; parts: Reply['content']; createdAt: string; lastUpdatedAt: string; reply: Reply}
  | {status: 'settled'; createdAt: string; answer: TaskAnswer}

type Ctx = {
  envelope: unknown
  signal: AbortSignal
  progressToken: string | number | undefined
  notify: (params: Record<string, unknown>) => Promise<void>
}

export async function runHub(env: NodeJS.ProcessEnv, agent: InitHarnessId): Promise<CliOutcome> {
  const home = concivHome({env})
  const headers = {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: agent}
  const clients = new Map<string, Promise<MCPClient>>()
  const owners = new Map<SessionId, Usable>()
  const jobTasks = new Map<string, JobTask>()

  function clientFor(engine: Usable): Promise<MCPClient> {
    const held = clients.get(engine.row.id)
    if (held !== undefined) return held
    const connecting = createMCPClient({
      transport: {type: 'http', url: engine.mcpUrl, headers},
      name: 'conciv-hub',
      version: cliManifest.version,
    })
    clients.set(engine.row.id, connecting)
    connecting.catch(() => dropClients(engine))
    return connecting
  }

  function dropClients(engine: Usable): void {
    clients.delete(engine.row.id)
  }

  async function send(engine: Usable, call: Call): Promise<Reply> {
    const client = await clientFor(engine)
    return client.request(
      {method: 'tools/call', params: {name: call.name, arguments: call.args}},
      {signal: call.signal, ...(call.progress === undefined ? {} : {onprogress: call.progress})},
    )
  }

  async function engines(): Promise<Engines> {
    const first = await liveEngines(home)
    const checked: Checked =
      first.unreachable.length === 0 ? first : await homeRead(home, askAgain(home, first.unreachable))
    const live = first.unreachable.length === 0 ? first.live : [...first.live, ...checked.live]
    const sorted = live.map(usable)
    return {
      usable: sorted.flatMap((entry) => (entry.usable === null ? [] : [entry.usable])),
      unreachable: [
        ...sorted.flatMap((entry) => (entry.usable === null ? [{root: entry.row.root, error: entry.error}] : [])),
        ...checked.unreachable,
      ],
    }
  }

  async function engineTabs(engine: Usable): Promise<{tabs: Array<Record<string, unknown>>; failure: string | null}> {
    const call = {name: LIST_TABS_TOOL_NAME, args: {}, signal: AbortSignal.timeout(5_000)}
    return send(engine, {...call, progress: undefined}).then(
      (reply) => {
        const text = TextContentSchema.safeParse(reply).data?.content[0]?.text
        const answer = TabsAnswerSchema.safeParse(readJson(text ?? ''))
        if (reply.isError === true || !answer.success) return {tabs: [], failure: text ?? 'list_tabs answered no tabs'}
        for (const row of answer.data.tabs) owners.set(row.tab, engine)
        return {tabs: answer.data.tabs, failure: null}
      },
      (error: unknown) => {
        dropClients(engine)
        return {tabs: [], failure: failureText(error)}
      },
    )
  }

  async function listTabsCall(): Promise<Reply> {
    try {
      const {usable: live, unreachable} = await engines()
      if (live.length === 0 && unreachable.length === 0) return failed(cliErrors.NO_ENGINE_RUNNING({home}).message)
      owners.clear()
      const listed = await Promise.all(live.map(async (engine) => ({engine, ...(await engineTabs(engine))})))
      const failures = listed.flatMap((entry) =>
        entry.failure === null ? [] : [{root: entry.engine.row.root, error: entry.failure}],
      )
      const listing = {tabs: listed.flatMap((entry) => entry.tabs), unreachable: [...unreachable, ...failures]}
      return {content: [{type: 'text', text: JSON.stringify(listing)}]}
    } catch (error) {
      return failed(failureText(error))
    }
  }

  async function findOwner(tab: SessionId): Promise<Usable> {
    const known = owners.get(tab)
    if (known !== undefined) return known
    const {usable: live, unreachable} = await engines()
    const listed = await Promise.all(live.map(async (engine) => ({engine, ...(await engineTabs(engine))})))
    const holders = listed.filter((entry) => entry.tabs.some((row) => row.tab === tab))
    const [only, second] = holders
    if (only !== undefined && second !== undefined)
      throw cliErrors.TAB_ON_TWO_ENGINES({tab, first: only.engine.row.root, second: second.engine.row.root})
    if (only !== undefined) return only.engine
    const failures = [
      ...listed.flatMap((entry) => (entry.failure === null ? [] : [`${entry.engine.row.root} (${entry.failure})`])),
      ...(unreachable.length === 0 ? [] : [silence(unreachable)]),
    ]
    if (failures.length === 0) throw cliErrors.HUB_TAB_NOT_OPEN({tab})
    throw cliErrors.TAB_PROBES_FAILED({tab, failures: failures.join('; ')})
  }

  async function runner(): Promise<Usable> {
    const {usable: live, unreachable} = await engines()
    const [first] = live
    if (first !== undefined) return first
    if (unreachable.length === 0) throw cliErrors.NO_ENGINE_RUNNING({home})
    throw cliErrors.NO_USABLE_RUNNER({named: silence(unreachable)})
  }

  async function forward(call: Call, tab: SessionId | undefined, resent = false): Promise<Reply> {
    const engine = await (tab === undefined ? runner() : findOwner(tab))
    try {
      const reply = await send(engine, call)
      if (tab !== undefined && reply.isError === true) owners.delete(tab)
      return reply
    } catch (error) {
      dropClients(engine)
      if (tab !== undefined) owners.delete(tab)
      if (!resent && unrun(error)) return forward(call, tab, true)
      if (tab !== undefined)
        throw cliErrors.TAB_CALL_FAILED({tab, root: engine.row.root, reason: failureText(error), ...causeFrom(error)})
      throw cliErrors.CALL_FAILED({
        root: engine.row.root,
        reason: failureText(error),
        after: 'the next call looks up the running conciv dev servers again',
        ...causeFrom(error),
      })
    }
  }

  async function toolCall(name: string, input: Record<string, unknown>, tab: SessionId | undefined, ctx: Ctx) {
    const call = {name, args: input, signal: ctx.signal, progress: progressRelay(ctx)}
    return forward(call, tab).catch((error: unknown) => failed(failureText(error)))
  }

  async function executeCall(input: Record<string, unknown>, tab: SessionId | undefined, ctx: Ctx) {
    const reply = await toolCall(EXECUTE_TOOL_NAME, input, tab, ctx)
    const running = JobsMetaSchema.safeParse(reply).data?.['_meta']['conciv/jobs'].running ?? []
    if (tab === undefined || running.length === 0 || !TasksCapableSchema.safeParse(ctx.envelope).success) return reply
    const taskId = `tsk_${randomUUID()}`
    const now = new Date().toISOString()
    jobTasks.set(taskId, {status: 'working', tab, parts: [], createdAt: now, lastUpdatedAt: now, reply})
    return {
      content: [],
      resultType: 'task',
      taskId,
      status: 'working',
      createdAt: now,
      lastUpdatedAt: now,
      ttlMs: TASK_TTL_MS,
      pollIntervalMs: TASK_POLL_MS,
    }
  }

  function knownTask(taskId: string): JobTask {
    const expired = Date.now() - TASK_TTL_MS
    for (const [id, task] of jobTasks) {
      if (Date.parse(task.createdAt) < expired) jobTasks.delete(id)
    }
    const task = jobTasks.get(taskId)
    if (task === undefined) throw Object.assign(new Error(`no job task ${taskId}`), {code: UNKNOWN_TASK})
    return task
  }

  async function jobTask(params: unknown): Promise<TaskAnswer> {
    const {taskId} = TaskIdParamsSchema.parse(params)
    const task = knownTask(taskId)
    if (task.status === 'settled') return task.answer
    const signal = AbortSignal.timeout(TASK_POLL_MS + 5_000)
    const call = {name: WAIT_JOBS_TOOL_NAME, args: {tab: task.tab, waitMs: TASK_POLL_MS}, signal, progress: undefined}
    const polled = await forward(call, task.tab).catch((error: unknown) => {
      log.error({action: 'conciv mcp', message: `polling task ${taskId} failed; the next poll asks again`, error})
      return null
    })
    const current = knownTask(taskId)
    if (current.status === 'settled') return current.answer
    const jobs = JobsMetaSchema.safeParse(polled).data?.['_meta']['conciv/jobs']
    const parts = [
      ...current.parts,
      ...(polled === null || jobs === undefined ? [] : polled.content.slice(0, jobs.parts)),
    ]
    const stamped = {taskId, createdAt: current.createdAt, ttlMs: TASK_TTL_MS}
    if (jobs === undefined || jobs.running.length > 0) {
      jobTasks.set(taskId, {...current, parts})
      return {
        resultType: 'complete',
        ...stamped,
        status: 'working',
        lastUpdatedAt: current.lastUpdatedAt,
        pollIntervalMs: TASK_POLL_MS,
      }
    }
    const failedJob = polled?.isError === true || current.reply.isError === true
    const result = {
      ...current.reply,
      content: [...current.reply.content, ...parts],
      ...(failedJob ? {isError: true} : {}),
    }
    const answer = {
      resultType: 'complete',
      ...stamped,
      status: 'completed',
      lastUpdatedAt: new Date().toISOString(),
      result,
    }
    jobTasks.set(taskId, {status: 'settled', createdAt: current.createdAt, answer})
    return answer
  }

  async function describedTools(): Promise<Record<ToolName, string>> {
    const engine = await runner().catch(() => null)
    if (engine === null) return FALLBACK_DESCRIPTIONS
    const listed = await clientFor(engine)
      .then((client) => client.request({method: 'tools/list', params: {}}, ToolsListSchema))
      .catch((error: unknown) => {
        log.error({action: 'conciv mcp', message: 'reading the tool descriptions failed', error: failureText(error)})
        return null
      })
    const described = (name: ToolName): string =>
      listed?.tools.find((tool) => tool.name === name)?.description ?? FALLBACK_DESCRIPTIONS[name]
    return {[EXECUTE_TOOL_NAME]: described(EXECUTE_TOOL_NAME), [DISCOVER_TOOL_NAME]: described(DISCOVER_TOOL_NAME)}
  }

  const descriptions = await describedTools()

  function serveTools(server: McpServer): void {
    server.registerTool(
      EXECUTE_TOOL_NAME,
      {description: descriptions[EXECUTE_TOOL_NAME], inputSchema: ExecuteInputSchema},
      async (input, ctx) => executeCall(input, input.tab, readCtx(ctx)),
    )
    server.registerTool(
      DISCOVER_TOOL_NAME,
      {description: descriptions[DISCOVER_TOOL_NAME], inputSchema: DiscoverInputSchema},
      async (input, ctx) => toolCall(DISCOVER_TOOL_NAME, input, input.tab, readCtx(ctx)),
    )
    server.registerTool(
      WAIT_JOBS_TOOL_NAME,
      {description: WAIT_JOBS_DESCRIPTION, inputSchema: WaitJobsInputSchema},
      async (input, ctx) => toolCall(WAIT_JOBS_TOOL_NAME, input, input.tab, readCtx(ctx)),
    )
    server.registerTool(
      LIST_TABS_TOOL_NAME,
      {description: LIST_TABS_DESCRIPTION, inputSchema: ListTabsInputSchema},
      async () => listTabsCall(),
    )
    server.server.setRequestHandler('tasks/get', {params: TaskIdParamsSchema}, jobTask)
  }

  const server = createMCPServer({
    name: 'conciv-hub',
    version: cliManifest.version,
    sessions: 'memory',
    setup: serveTools,
  })
  const served = serveMCPStdio({...server, fetch: async (request) => server.fetch(await withTaskName(request))})
  await once(process.stdin, 'end')
  await served.close()
  await Promise.all([...clients.values()].map((client) => client.then((open) => open.close()).catch(() => undefined)))
  return {report: 'none', code: 0}
}

function usable(
  row: EngineRow,
): {row: EngineRow; usable: Usable; error: null} | {row: EngineRow; usable: null; error: string} {
  if (row.mcpUrl === null || !URL.canParse(row.mcpUrl))
    return {row, usable: null, error: cliErrors.ENGINE_WITHOUT_MCP({root: row.root}).message}
  if ((row.hubProtocol ?? 1) > HUB_PROTOCOL) {
    const tooOld = cliErrors.HUB_TOO_OLD({root: row.root, engine: row.hubProtocol ?? 1, hub: HUB_PROTOCOL})
    return {row, usable: null, error: `${tooOld.message}; ${tooOld.fix ?? ''}`}
  }
  const host = new URL(row.mcpUrl).hostname
  if (!LOOPBACK_HOSTS.includes(host))
    return {row, usable: null, error: cliErrors.MCP_NOT_LOOPBACK({root: row.root, host}).message}
  return {row, usable: {row, mcpUrl: row.mcpUrl}, error: null}
}

function readCtx(ctx: {
  mcpReq: {
    envelope?: unknown
    signal: AbortSignal
    notify: (notification: {method: 'notifications/progress'; params: Record<string, unknown>}) => Promise<void>
  }
}): Ctx {
  return {
    envelope: ctx.mcpReq.envelope,
    signal: ctx.mcpReq.signal,
    progressToken: ProgressMetaSchema.safeParse(ctx.mcpReq).data?.['_meta'].progressToken,
    notify: (params) => ctx.mcpReq.notify({method: 'notifications/progress', params}),
  }
}

function progressRelay(ctx: Ctx): Call['progress'] {
  const progressToken = ctx.progressToken
  if (progressToken === undefined) return undefined
  return (progress) => {
    ctx.notify({...progress, progressToken}).catch(() => undefined)
  }
}

function unrun(error: unknown): boolean {
  return (
    error instanceof MCPConnectionError ||
    RefusedSchema.safeParse(error).success ||
    UnauthorizedSchema.safeParse(error).success
  )
}

async function withTaskName(request: Request): Promise<Request> {
  if (!request.headers.get('mcp-method')?.startsWith('tasks/') || request.headers.has('mcp-name')) return request
  const body = await request.text()
  const taskId = TaskRequestSchema.safeParse(readJson(body)).data?.params.taskId
  const headers = new Headers(request.headers)
  if (taskId !== undefined) headers.set('mcp-name', taskId)
  return new Request(request.url, {method: request.method, headers, body, signal: request.signal})
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function failed(text: string): Reply {
  return {content: [{type: 'text', text}], isError: true}
}
