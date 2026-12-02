import {once} from 'node:events'
import {z} from 'zod'
import {log} from 'evlog'
import {
  Client,
  SdkHttpError,
  StreamableHTTPClientTransport,
  type CallToolResult,
  type RequestOptions,
  type Tool,
} from '@modelcontextprotocol/client'
import {createMCPServer, type McpServer} from '@tanstack/ai-mcp/server'
import {serveMCPStdio} from '@tanstack/ai-mcp/server/stdio'
import {concivHome, HUB_PROTOCOL, type EngineRow} from '@conciv/home'
import {
  DISCOVER_TOOL_NAME,
  EXECUTE_TOOL_NAME,
  LIST_TABS_TOOL_NAME,
  WAIT_JOBS_TOOL_NAME,
} from '@conciv/protocol/execute-schemas'
import {CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER, SessionId} from '@conciv/types/chat-types'
import type {InitHarnessId} from '@conciv/types/harness-types'
import cliManifest from '../package.json' with {type: 'json'}
import type {CliOutcome} from './envelope.js'
import {ENGINE_READ_MS, errorText, runningEngines, TOO_OLD} from './engine-read.js'
import {serveArgv} from './serve-argv.js'
import {causeFrom, cliErrors} from '@conciv/errors'

const PROTOCOL_VERSION = '2026-07-28'

const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '[::1]']

const TabArgsSchema = z.object({tab: SessionId.optional()}).loose()

const NoArgsSchema = z.object({})

const ListedTabsSchema = z.object({structuredContent: z.object({tabs: z.array(z.unknown())})})

const RefusedSchema = z.object({code: z.literal('ECONNREFUSED')})

const FALLBACK_DESCRIPTIONS = {
  [EXECUTE_TOOL_NAME]:
    'Run TypeScript in the sandbox of a running conciv dev server. Every capability is an async external_* function; pass the tab from list_tabs as tab.',
  [DISCOVER_TOOL_NAME]: 'Typed signatures for the named external_* capabilities of execute_typescript.',
  [WAIT_JOBS_TOOL_NAME]: 'Wait for the result of a script or page list that answered with a job id and a wait call.',
  [LIST_TABS_TOOL_NAME]: 'List the open conciv tabs of every running conciv dev server on this machine.',
}

type ToolName = keyof typeof FALLBACK_DESCRIPTIONS

const TAB_TOOLS: ToolName[] = [EXECUTE_TOOL_NAME, DISCOVER_TOOL_NAME, WAIT_JOBS_TOOL_NAME]

type TabArgs = z.infer<typeof TabArgsSchema>

type Usable = {id: string; root: string; mcpUrl: string}

type Unreachable = {root: string; error: string}

type Engines = {usable: Usable[]; unreachable: Unreachable[]}

type CallContext = {
  mcpReq: {
    signal: AbortSignal
    _meta?: {progressToken?: string | number}
    notify: (notification: {method: 'notifications/progress'; params: Record<string, unknown>}) => Promise<void>
  }
}

export async function runHub(env: NodeJS.ProcessEnv, agent: InitHarnessId): Promise<CliOutcome> {
  const home = concivHome({env})
  const headers = {[CONCIV_ORIGIN_HEADER]: 'hub', [CONCIV_CLIENT_HEADER]: agent}
  const clients = new Map<string, Promise<Client>>()
  const targets = new Map<SessionId | null, Promise<Usable>>()

  async function readEngines(): Promise<Engines> {
    const checked = await runningEngines(home)
    const rows = checked.live.map((row) => usableRow(row, agent))
    return {
      usable: rows.flatMap((row) => (typeof row === 'string' ? [] : [row])),
      unreachable: [
        ...checked.unreachable,
        ...checked.live.flatMap((row, index) => {
          const refused = rows[index]
          return typeof refused === 'string' ? [{root: row.root, error: refused}] : []
        }),
      ],
    }
  }

  function clientFor(engine: Usable): Promise<Client> {
    const held = clients.get(engine.id)
    if (held !== undefined) return held
    const connecting = connect(engine.mcpUrl, headers)
    clients.set(engine.id, connecting)
    connecting.catch(() => dropClient(engine.id, connecting))
    return connecting
  }

  function dropClient(id: string, dropped: Promise<Client>): void {
    if (clients.get(id) === dropped) clients.delete(id)
  }

  async function tabsOn(engine: Usable, args: {tab?: SessionId}): Promise<unknown[]> {
    const held = clientFor(engine)
    try {
      const listed = await (
        await held
      ).callTool({name: LIST_TABS_TOOL_NAME, arguments: args}, {timeout: ENGINE_READ_MS})
      const tabs = ListedTabsSchema.safeParse(listed)
      if (!tabs.success) throw cliErrors.PROBE_FAILED({text: resultText(listed)})
      return tabs.data.structuredContent.tabs
    } catch (error) {
      dropClient(engine.id, held)
      throw error
    }
  }

  async function findOwner(tab: SessionId): Promise<Usable> {
    const engines = await readEngines()
    const asked = await Promise.all(
      engines.usable.map((engine) =>
        tabsOn(engine, {tab}).then(
          (tabs) => ({engine, open: tabs.length > 0, failure: null}),
          (error: unknown) => ({engine, open: false, failure: errorText(error)}),
        ),
      ),
    )
    const [only, second] = asked.filter((answer) => answer.open)
    if (only !== undefined && second !== undefined) {
      throw cliErrors.TAB_ON_TWO_ENGINES({tab, first: only.engine.root, second: second.engine.root})
    }
    if (only !== undefined) return only.engine
    const failures = [
      ...engines.unreachable.map(unreachableText),
      ...asked.flatMap((answer) => (answer.failure === null ? [] : [`${answer.engine.root} (${answer.failure})`])),
    ]
    if (failures.length === 0) throw cliErrors.HUB_TAB_NOT_OPEN({tab})
    throw cliErrors.TAB_PROBES_FAILED({tab, failures: failures.join('; ')})
  }

  async function firstEngine(): Promise<Usable> {
    const engines = await readEngines()
    const [first] = engines.usable
    if (first !== undefined) return first
    throw cliErrors.NO_USABLE_RUNNER({named: engines.unreachable.map(unreachableText).join('; ')})
  }

  function target(tab: SessionId | null): Promise<Usable> {
    const held = targets.get(tab)
    if (held !== undefined) return held
    const finding = tab === null ? firstEngine() : findOwner(tab)
    targets.set(tab, finding)
    finding.catch(() => forget(tab, finding))
    return finding
  }

  function forget(tab: SessionId | null, kept: Promise<Usable>): void {
    if (targets.get(tab) === kept) targets.delete(tab)
  }

  async function forward(name: ToolName, args: TabArgs, ctx: CallContext, resent = false): Promise<CallToolResult> {
    const tab = args.tab ?? null
    const kept = target(tab)
    const engine = await kept
    const held = clientFor(engine)
    try {
      const result = await (await held).callTool({name, arguments: args}, relay(ctx))
      if (result.isError === true) forget(tab, kept)
      return result
    } catch (error) {
      forget(tab, kept)
      dropClient(engine.id, held)
      if (!resent && unrun(error)) return forward(name, args, ctx, true)
      const reason = errorText(error)
      if (tab === null) {
        throw cliErrors.CALL_FAILED({
          root: engine.root,
          reason,
          after: 'the next call looks up a running conciv dev server again',
          ...causeFrom(error),
        })
      }
      throw cliErrors.TAB_CALL_FAILED({tab, root: engine.root, reason, ...causeFrom(error)})
    }
  }

  async function listAllTabs(): Promise<CallToolResult> {
    const engines = await readEngines()
    const listed = await Promise.all(
      engines.usable.map((engine) =>
        tabsOn(engine, {}).then(
          (tabs) => ({tabs, unreachable: []}),
          (error: unknown) => ({tabs: [], unreachable: [{root: engine.root, error: errorText(error)}]}),
        ),
      ),
    )
    const merged = {
      tabs: listed.flatMap((answer) => answer.tabs),
      unreachable: [...engines.unreachable, ...listed.flatMap((answer) => answer.unreachable)],
    }
    return {content: [{type: 'text', text: JSON.stringify(merged)}], structuredContent: merged}
  }

  async function engineTools(): Promise<Tool[]> {
    const engine = await firstEngine()
    const listed = await (await clientFor(engine)).listTools(undefined, {timeout: ENGINE_READ_MS})
    return listed.tools
  }

  const tools = await engineTools().catch((error: unknown) => {
    logHub('reading the tools of a running conciv engine failed; using the built-in descriptions', error)
    return []
  })

  function serveTools(server: McpServer): void {
    for (const name of TAB_TOOLS) {
      const tool = tools.find((candidate) => candidate.name === name)
      server.registerTool(
        name,
        {
          description: tool?.description ?? FALLBACK_DESCRIPTIONS[name],
          inputSchema: advertised(tool?.inputSchema),
        },
        async (args, ctx) => forward(name, args, ctx),
      )
    }
    server.registerTool(
      LIST_TABS_TOOL_NAME,
      {
        description:
          tools.find((candidate) => candidate.name === LIST_TABS_TOOL_NAME)?.description ??
          FALLBACK_DESCRIPTIONS[LIST_TABS_TOOL_NAME],
        inputSchema: NoArgsSchema,
      },
      async () => listAllTabs(),
    )
  }

  const server = createMCPServer({
    name: 'conciv-hub',
    version: cliManifest.version,
    sessions: 'memory',
    setup: serveTools,
  })
  const served = serveMCPStdio(server)
  await once(process.stdin, 'end')
  await served.close()
  await Promise.all([...clients.values()].map((held) => held.then((client) => client.close()).catch(() => undefined)))
  return {report: 'none', code: 0}
}

function usableRow(row: EngineRow, agent: InitHarnessId): Usable | string {
  if (row.mcpUrl === null) return TOO_OLD
  if (!URL.canParse(row.mcpUrl)) return 'refused: its MCP address is not a URL'
  const address = new URL(row.mcpUrl)
  if (!LOOPBACK_HOSTS.includes(address.hostname)) {
    return `refused: its MCP address ${address.host} is not on this machine`
  }
  const protocol = row.hubProtocol ?? HUB_PROTOCOL
  if (protocol > HUB_PROTOCOL) {
    return `the engine speaks hub protocol ${protocol} and this hub speaks ${HUB_PROTOCOL}; update the hub: ${serveArgv(agent).join(' ')}`
  }
  return {id: row.id, root: row.root, mcpUrl: row.mcpUrl}
}

async function connect(mcpUrl: string, headers: Record<string, string>): Promise<Client> {
  const client = new Client(
    {name: 'conciv-hub', version: cliManifest.version},
    {versionNegotiation: {mode: {pin: PROTOCOL_VERSION}}},
  )
  await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), {requestInit: {headers}}))
  return client
}

function advertised(engineSchema: Tool['inputSchema'] | undefined) {
  if (engineSchema === undefined) return TabArgsSchema
  const standard = TabArgsSchema['~standard']
  return {'~standard': {...standard, jsonSchema: {input: () => engineSchema, output: () => engineSchema}}}
}

function relay(ctx: CallContext): RequestOptions {
  const progressToken = ctx.mcpReq._meta?.progressToken
  if (progressToken === undefined) return {signal: ctx.mcpReq.signal}
  return {
    signal: ctx.mcpReq.signal,
    resetTimeoutOnProgress: true,
    onprogress: (progress) => {
      ctx.mcpReq
        .notify({method: 'notifications/progress', params: {...progress, progressToken}})
        .catch((error: unknown) => logHub('relaying progress to the agent failed', error))
    },
  }
}

function refused(error: unknown): boolean {
  if (RefusedSchema.safeParse(error).success) return true
  return error instanceof Error && error.cause !== undefined && refused(error.cause)
}

function unrun(error: unknown): boolean {
  return refused(error) || (error instanceof SdkHttpError && error.status === 401)
}

function unreachableText(entry: Unreachable): string {
  return `${entry.root} (${entry.error})`
}

function resultText(result: CallToolResult): string {
  return result.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n')
}

function logHub(message: string, error: unknown): void {
  log.error({action: 'conciv mcp', message, error: errorText(error)})
}
