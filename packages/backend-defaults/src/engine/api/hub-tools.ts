import {z} from 'zod'
import type {McpServer} from '../../ai.js'
import {
  cappedText,
  codeDiscoverReply,
  codeExecuteReply,
  type CodeDescriptions,
  type CodeDiscoverResult,
  type CodeExecuteResult,
  type CodeReply,
  type Project,
  type SessionMeta,
} from '@conciv/protocol'
import type {BrowserTabList} from '@conciv/protocol/schema/browser-tab'
import {SessionId} from '@conciv/types/chat-types'
import {EXECUTE_TOOL_NAME} from '@conciv/protocol/execute-schemas'

const DISCOVER_TOOL_NAME = 'discover_tools'

const LIST_TABS_TOOL_NAME = 'list_tabs'

const WAIT_JOBS_TOOL_NAME = 'wait_jobs'

const WAIT_JOBS_MS = 20_000

const READ_MS = 2_000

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
  waitMs: z
    .number()
    .int()
    .min(0)
    .max(WAIT_JOBS_MS)
    .optional()
    .describe('How long to wait for a script to finish, in milliseconds; 20000 when left out.'),
})

const JOBS_META = 'conciv/jobs'

const HAND_OFF_ADVICE =
  ' A call into a tab that is still running after about 10 seconds (most often because it waits for the user to approve it in the tab) answers "Script <id> is still running" instead of its result; the script keeps running. Call wait_jobs with the same tab, again while it says the script is still running, to get its result; do not run the code again.'

const WAIT_JOBS_DESCRIPTION =
  'Wait up to 20 seconds for the scripts still running on a conciv tab (execute_typescript answered "Script <id> is still running", usually because the user is approving it in the tab) and return the result of each one that finished. If one is still running, call wait_jobs again with the same tab; do not run its code again. A script the user stopped in the tab returns as cancelled.'

const LIST_TABS_DESCRIPTION =
  'List the open conciv tabs of this conciv dev server. conciv tabs are live web pages running the conciv widget. When the user refers to a conciv tab, session or page in words, call list_tabs and match their words against project, branch, root, href, pageTitle and sessionTitle. If exactly one tab matches, use it and tell the user which one you picked (project, branch, URL). If more than one matches, do not guess: ask the user which one, naming the field that differs. Prefer a tab whose state is visible only when the user says "this one" or "the one I have open". If none match, say so and list what is open. A tab\'s instructions are its project\'s rules: follow them on every call into that tab. Then pass the id of that tab as tab on every execute_typescript and discover_tools call. When a session has more than one browser tab (browserTabs lists each with its href), calls go to the one focused last, which is the first listed; tell the user which one (href). A call into a tab waits until the user approves it in that tab, and answers with a running script to fetch with wait_jobs when the approval takes long; if it says the user denied you access, stop and tell the user, do not retry.'

const FALLBACK_DESCRIPTIONS = {
  [EXECUTE_TOOL_NAME]: `Run TypeScript in the sandbox of this conciv dev server. Every capability is an async external_* function. list_tabs lists the open conciv tabs (live pages running the conciv widget); pick the one the user means and pass its id as tab on every execute_typescript and discover_tools call. Return a value to pass results back.`,
  [DISCOVER_TOOL_NAME]:
    'Typed signatures for the named external_* capabilities of execute_typescript; pass the same tab as on execute_typescript.',
}

const JobReplySchema = z.object({
  content: z.array(
    z.discriminatedUnion('type', [
      z.object({type: z.literal('text'), text: z.string()}),
      z.object({type: z.literal('image'), data: z.string(), mimeType: z.string()}),
    ]),
  ),
})

type Waited = {id: string; status: string; output?: string; error?: string}

type JobsReply = CodeReply & {_meta?: {[JOBS_META]: {running: string[]; parts: number}}}

export type HubEngine = {
  describe: (signal: AbortSignal) => Promise<CodeDescriptions>
  execute: (input: {sessionId?: SessionId; typescriptCode: string}, signal: AbortSignal) => Promise<CodeExecuteResult>
  discover: (input: {sessionId?: SessionId; toolNames: string[]}, signal: AbortSignal) => Promise<CodeDiscoverResult>
  startedJobs: (sessionId: SessionId, toolCallIds: string[]) => Promise<string[]>
  waitJobs: (ids: string[], waitMs: number) => Promise<Waited[]>
  project: () => Promise<Project>
  openSessions: () => Promise<SessionId[]>
  sessionMeta: (sessionId: SessionId) => Promise<SessionMeta | null>
  browserTabs: (sessionId: SessionId) => Promise<BrowserTabList>
  refusal: (client: string | null) => Promise<string | null>
}

export type HubDescriptions = Record<keyof typeof FALLBACK_DESCRIPTIONS, string>

type TabRow = {
  tab: SessionId
  project?: string
  branch?: string
  root: string
  instructions?: string
  href?: string
  pageTitle?: string
  state?: 'visible' | 'hidden'
  sessionTitle: string
  lastActive: string
  running: boolean
  harness: string
  browserTabs: Array<{id: string; href?: string; pageTitle?: string; state?: 'visible' | 'hidden'}>
}

export type HubTools = {
  setup: (server: McpServer, engine: HubEngine, descriptions: HubDescriptions, refusal: string | null) => void
}

export function createHubTools(): HubTools {
  const owed = new Map<SessionId, string[]>()

  function owedOn(tab: SessionId): string[] {
    return owed.get(tab) ?? []
  }

  async function startedJobs(engine: HubEngine, tab: SessionId, calls: string[], signal: AbortSignal) {
    if (calls.length === 0 || signal.aborted) return []
    return engine.startedJobs(tab, calls)
  }

  async function reportedJobs(engine: HubEngine, tab: SessionId, jobs: string[], signal: AbortSignal, waitMs = 0) {
    owed.set(tab, jobs)
    if (jobs.length === 0 || signal.aborted) return []
    const waited = await engine.waitJobs(jobs, waitMs)
    const stillRunning = waited.filter((job) => job.status === 'running').map((job) => job.id)
    owed.set(
      tab,
      owedOn(tab).filter((id) => !jobs.includes(id) || stillRunning.includes(id)),
    )
    return waited.filter((job) => job.status !== 'running')
  }

  async function executeCall(
    engine: HubEngine,
    input: z.infer<typeof ExecuteInputSchema>,
    signal: AbortSignal,
  ): Promise<JobsReply> {
    const tab = input.tab
    const executed = await engine.execute({...sessionInput(tab), typescriptCode: input.typescriptCode}, signal).then(
      (value) => ({reply: codeExecuteReply(value), calls: value.calls}),
      (error: unknown) => ({reply: failed(errorText(error)), calls: []}),
    )
    if (tab === undefined) return executed.reply
    const started = await startedJobs(engine, tab, executed.calls, signal)
    const finished = await reportedJobs(engine, tab, [...owedOn(tab), ...started], signal)
    return withJobs(withFinished(executed.reply, finished), owedOn(tab), finished)
  }

  async function discoverCall(
    engine: HubEngine,
    input: z.infer<typeof DiscoverInputSchema>,
    signal: AbortSignal,
  ): Promise<CodeReply> {
    const tab = input.tab
    const discovered = await engine
      .discover({...sessionInput(tab), toolNames: input.toolNames}, signal)
      .then(codeDiscoverReply, (error: unknown) => failed(errorText(error)))
    if (tab === undefined) return discovered
    return withFinished(discovered, await reportedJobs(engine, tab, owedOn(tab), signal))
  }

  async function waitJobsCall(
    engine: HubEngine,
    input: z.infer<typeof WaitJobsInputSchema>,
    signal: AbortSignal,
  ): Promise<JobsReply> {
    const tab = input.tab
    if (owedOn(tab).length === 0)
      return withJobs({content: [{type: 'text', text: `No script is running on tab ${tab}.`}]}, [], [])
    const finished = await reportedJobs(engine, tab, owedOn(tab), signal, input.waitMs ?? WAIT_JOBS_MS)
    const left = owedOn(tab)
    const running = left.length === 0 ? [] : [{type: 'text' as const, text: stillRunningText(left)}]
    return withJobs({content: [...finished.flatMap(jobParts), ...running], ...failedMark(finished)}, left, finished)
  }

  function setup(server: McpServer, engine: HubEngine, descriptions: HubDescriptions, refusal: string | null): void {
    const gated = <Args, Ctx>(run: (args: Args, ctx: Ctx) => Promise<CodeReply>) =>
      refusal === null ? run : async () => failed(refusal)
    server.registerTool(
      EXECUTE_TOOL_NAME,
      {description: descriptions[EXECUTE_TOOL_NAME], inputSchema: ExecuteInputSchema},
      gated(async (input, ctx) => executeCall(engine, input, ctx.mcpReq.signal)),
    )
    server.registerTool(
      DISCOVER_TOOL_NAME,
      {description: descriptions[DISCOVER_TOOL_NAME], inputSchema: DiscoverInputSchema},
      gated(async (input, ctx) => discoverCall(engine, input, ctx.mcpReq.signal)),
    )
    server.registerTool(
      WAIT_JOBS_TOOL_NAME,
      {description: WAIT_JOBS_DESCRIPTION, inputSchema: WaitJobsInputSchema},
      gated(async (input, ctx) => waitJobsCall(engine, input, ctx.mcpReq.signal)),
    )
    server.registerTool(
      LIST_TABS_TOOL_NAME,
      {description: LIST_TABS_DESCRIPTION, inputSchema: ListTabsInputSchema},
      gated(async () => listTabsCall(engine)),
    )
  }

  return {setup}
}

export async function describeHubTools(engine: HubEngine): Promise<HubDescriptions> {
  const described: CodeDescriptions | null = await engine.describe(AbortSignal.timeout(READ_MS)).catch(() => null)
  return {
    [EXECUTE_TOOL_NAME]: (described?.execute ?? FALLBACK_DESCRIPTIONS[EXECUTE_TOOL_NAME]) + HAND_OFF_ADVICE,
    [DISCOVER_TOOL_NAME]: described?.discover ?? FALLBACK_DESCRIPTIONS[DISCOVER_TOOL_NAME],
  }
}

async function listTabsCall(engine: HubEngine): Promise<CodeReply> {
  try {
    const [project, open] = await Promise.all([engine.project(), engine.openSessions()])
    const rows = await Promise.all(open.map((sessionId) => sessionTab(engine, project, sessionId)))
    return {content: [{type: 'text', text: JSON.stringify({tabs: rows.flat()})}]}
  } catch (error) {
    return failed(errorText(error))
  }
}

async function sessionTab(engine: HubEngine, project: Project, sessionId: SessionId): Promise<TabRow[]> {
  const [meta, state] = await Promise.all([engine.sessionMeta(sessionId), engine.browserTabs(sessionId)])
  if (meta === null || meta.hidden) return []
  const browserTabs = state.tabs.map((tab) => ({
    id: tab.id,
    href: tab.url,
    pageTitle: tab.title,
    state: tab.visible ? ('visible' as const) : ('hidden' as const),
  }))
  const [first] = browserTabs
  return [
    {
      tab: sessionId,
      ...(project.name === null ? {} : {project: project.name}),
      ...(project.branch === null ? {} : {branch: project.branch}),
      root: project.root,
      ...(project.instructions === null ? {} : {instructions: project.instructions}),
      ...(first === undefined ? {} : {href: first.href, pageTitle: first.pageTitle, state: first.state}),
      sessionTitle: meta.title,
      lastActive: new Date(meta.updatedAt).toISOString(),
      running: meta.running,
      harness: meta.harnessKind,
      browserTabs,
    },
  ]
}

function sessionInput(tab: SessionId | undefined): {sessionId?: SessionId} {
  return tab === undefined ? {} : {sessionId: tab}
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function jobParts(job: Waited): CodeReply['content'] {
  const text = job.output ?? job.error ?? job.status
  const reply = JobReplySchema.safeParse(readJson(text))
  return reply.success ? reply.data.content : [{type: 'text', text: cappedText(text)}]
}

function failedMark(finished: readonly Waited[]): {isError?: true} {
  return finished.some((job) => job.status !== 'completed') ? {isError: true} : {}
}

function stillRunningText(jobs: readonly string[]): string {
  return `Still running: ${jobs.join(', ')}. Call wait_jobs with the same tab again for the result.`
}

function withJobs(reply: CodeReply, running: string[], finished: readonly Waited[]): JobsReply {
  return {...reply, _meta: {[JOBS_META]: {running, parts: finished.flatMap(jobParts).length}}}
}

function withFinished(reply: CodeReply, finished: readonly Waited[]): CodeReply {
  if (finished.length === 0) return reply
  return {...reply, content: [...finished.flatMap(jobParts), ...reply.content]}
}

function failed(text: string): CodeReply {
  return {content: [{type: 'text', text}], isError: true}
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
