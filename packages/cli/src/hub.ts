import {z} from 'zod'
import {cliErrors} from '@conciv/errors'
import {type EvlogError, log} from 'evlog'
import type {CliOutcome} from './envelope.js'
import type {MCPClient} from '@tanstack/ai-mcp'
import cliManifest from '../package.json' with {type: 'json'}
import type {InitHarnessId} from '@conciv/types/harness-types'
import {initContributions} from '@conciv/harness/init/registry'
import {serveStdio, StdioServerTransport} from '@modelcontextprotocol/server/stdio'
import {checkEngines, concivHome, type EngineRow, HUB_PROTOCOL} from '@conciv/home'
import {McpServer, type ServerContext, type Tool, type Transport} from '@modelcontextprotocol/server'
import {
  BrowserTabId,
  CONCIV_CLIENT_HEADER,
  CONCIV_HARNESS_SESSION_HEADER,
  CONCIV_ORIGIN_HEADER,
  HarnessSessionId,
  SessionId,
} from '@conciv/types/chat-types'
import {
  ENGINE_READ_MS,
  errorText,
  gatherTabs,
  homeRead,
  loopbackMcpUrl,
  readTabsAnswer,
  serverRow,
  type TabRow,
  type TabsListing,
  TabsListingSchema,
  type Unreachable,
  withEngineMcp,
} from './engine-read.js'

const NO_TIMEOUT_MS = 2 ** 31 - 1

const ORPHAN_POLL_MS = 1_000

const SHUTDOWN_SIGNALS: readonly NodeJS.Signals[] = ['SIGTERM', 'SIGINT', 'SIGHUP']

const TAB_INPUT = {
  type: 'string',
  description:
    'The browser tab (a page) to act on: a tab id (tab_...) list_tabs listed; it finds the dev server that holds the page. Leave it out to act on no page.',
}

const SESSION_INPUT = {
  type: 'string',
  description:
    'The conciv session (a chat) to run in: a session id (ses_...) list_tabs listed. Leave it out to run in your own session; with neither tab nor session, one conciv dev server must be running.',
}

const HUB_TOOLS: readonly Tool[] = [
  {
    name: 'list_tabs',
    description:
      "List the conciv browser tabs of the running app: the live pages running the conciv widget, on every conciv dev server on this machine, each with its project's instructions, the dev servers this hub reached as servers, each with its root, the address to open it at where it is known, and how many pages it holds, and the servers this hub cannot reach with why. No page is open where tabs is empty and servers is not, and the answer then says what to do about it. A page whose widget is not authorized on its dev server yet is listed with state unauthorized and authorize, what to ask the user to do; nothing can act in it until the user does.",
    inputSchema: {
      type: 'object',
      properties: {
        tab: {type: 'string', description: 'List only this page.'},
        session: {type: 'string', description: 'List only this session.'},
      },
    },
    outputSchema: z.toJSONSchema(TabsListingSchema, {io: 'output'}),
  },
  {
    name: 'execute_typescript',
    description:
      'Run TypeScript in the conciv sandbox of the running app, acting in the conciv browser tab passed as tab. Every capability is an async external_* function; call discover_tools first for their typed signatures. A script still running is answered as a job to read with wait_jobs.',
    inputSchema: {
      type: 'object',
      properties: {
        typescriptCode: {type: 'string', description: 'The script; return its result.'},
        tab: TAB_INPUT,
        session: SESSION_INPUT,
      },
      required: ['typescriptCode'],
    },
  },
  {
    name: 'discover_tools',
    description:
      'Look up conciv sandbox capabilities of the running app: the TypeScript signature, description and declared errors of each named capability of execute_typescript, in the tab passed as tab. Pass an empty toolNames to list every capability by name, grouped by namespace, with its one-line summary and no signature; then ask for the ones you need by name.',
    inputSchema: {
      type: 'object',
      properties: {toolNames: {type: 'array', items: {type: 'string'}}, tab: TAB_INPUT, session: SESSION_INPUT},
      required: ['toolNames'],
    },
  },
  {
    name: 'wait_jobs',
    description:
      'Wait for conciv background jobs: the jobs execute_typescript answered as running, in the session its reply names, and return each one that finished.',
    inputSchema: {
      type: 'object',
      properties: {jobs: {type: 'array', items: {type: 'string'}}, tab: TAB_INPUT, session: SESSION_INPUT},
    },
  },
]

const HUB_INSTRUCTIONS =
  "Use these conciv tools to see and drive the running app: its live pages with the conciv widget (conciv browser tabs), and the conciv dev server's logs, runs and background jobs. Use them instead of the conciv CLI or a scripted browser. Order: call list_tabs first to find the page; it also returns each project's instructions. Then call discover_tools with that page's tab id for the typed signatures of the sandbox capabilities you need, and execute_typescript with that tab to run a script that calls them; you run in your own session unless you pass session. A script that is still running comes back as a job; read it with wait_jobs and the session its reply names. An empty tabs with a server named in servers means that dev server answered and no page of it is open; only an empty servers means none answered. A server whose address is null does not say where to open it: ask the user for the dev server's address. With more than one server listed, every call names a tab or a session, because the hub picks a server on its own only when exactly one is running; the answer's guidance says so. Pass tab or session on every call when more than one conciv dev server runs."

const ArgumentsSchema = z.object({tab: BrowserTabId.optional(), session: SessionId.optional()}).loose()

const CauseSchema = z.object({cause: z.unknown()})

const UnrunSchema = z.union([
  z.object({code: z.literal('ECONNREFUSED')}),
  z.object({code: z.literal(401)}),
  z.object({status: z.literal(401)}),
])

type Usable = {row: EngineRow; mcpUrl: string}

type CallAnswer = Awaited<ReturnType<MCPClient['callTool']>>

type Engines = {usable: Usable[]; unreachable: Unreachable[]}

type Target = {engine: Usable; failure: null} | {engine: null; failure: EvlogError}

type Lookup = {engine: Usable; held: boolean; failure: Unreachable | null}

type CallParams = {name: string; arguments?: Record<string, unknown>}

type Named = {tab?: BrowserTabId; session?: SessionId}

export async function runHub(env: NodeJS.ProcessEnv, agent: InitHarnessId): Promise<CliOutcome> {
  const home = concivHome({env})
  const declared = initContributions[agent].hub
  const sessionVariable = declared?.sessionEnv
  const startedSession =
    HarnessSessionId.safeParse(sessionVariable === undefined ? undefined : env[sessionVariable]?.trim()).data ??
    HarnessSessionId.parse(crypto.randomUUID())

  function callSession(context: ServerContext): HarnessSessionId {
    const fromCall = declared?.sessionMeta?.(context.mcpReq._meta ?? {})
    return HarnessSessionId.safeParse(fromCall).data ?? startedSession
  }

  function callEngine(engine: Usable, params: CallParams, context: ServerContext, timeout = NO_TIMEOUT_MS) {
    const progressToken = context.mcpReq._meta?.progressToken
    const signal = AbortSignal.any([context.mcpReq.signal, AbortSignal.timeout(timeout)])
    const headers = {
      [CONCIV_ORIGIN_HEADER]: 'hub',
      [CONCIV_CLIENT_HEADER]: agent,
      [CONCIV_HARNESS_SESSION_HEADER]: callSession(context),
    }
    return withEngineMcp(engine.mcpUrl, headers, signal, (client) =>
      client.request(
        {method: 'tools/call', params},
        {
          timeout,
          signal,
          ...(progressToken === undefined
            ? {}
            : {
                onprogress: (progress) =>
                  void context.mcpReq.notify({
                    method: 'notifications/progress',
                    params: {...progress, progressToken},
                  }),
              }),
        },
      ),
    )
  }

  async function readEngines(): Promise<Engines> {
    const checked = await homeRead(home, checkEngines(home, {timeoutMs: ENGINE_READ_MS}))
    const verdicts = checked.live.map((row) => ({row, verdict: engineVerdict(row, agent)}))
    return {
      usable: verdicts.flatMap(({verdict}) => (verdict.engine === null ? [] : [verdict.engine])),
      unreachable: [
        ...checked.unreachable,
        ...verdicts.flatMap(({row, verdict}) =>
          verdict.engine === null ? [{root: row.root, error: verdict.failure.message}] : [],
        ),
      ],
    }
  }

  function readTabs(engine: Usable, args: Record<string, unknown>, context: ServerContext) {
    return callEngine(
      engine,
      {name: 'list_tabs', arguments: args},
      {...context, mcpReq: {...context.mcpReq, _meta: {}}},
      ENGINE_READ_MS,
    )
  }

  function engineTabs(engine: Usable, context: ServerContext): Promise<TabsListing> {
    const root = engine.row.root
    const unread = (error: string): TabsListing => ({tabs: [], servers: [], unreachable: [{root, error}]})
    return readTabs(engine, {}, context).then(
      (answer) => {
        const read = readTabsAnswer(answer)
        if (read.tabs === null) return unread(read.failure)
        return {
          tabs: read.tabs,
          servers: [serverRow({root, rows: read.tabs, server: read.server})],
          unreachable: [],
        }
      },
      (error: unknown) => unread(errorText(error)),
    )
  }

  async function readAllTabs(engines: Engines, context: ServerContext): Promise<TabsListing> {
    const reads = await Promise.all(engines.usable.map((engine) => engineTabs(engine, context)))
    return gatherTabs(reads, engines.unreachable)
  }

  async function listAllTabs(context: ServerContext) {
    const engines = await readEngines()
    if (engines.usable.length === 0 && engines.unreachable.length === 0)
      return failed(cliErrors.NO_ENGINE_RUNNING({home}))
    const listing = await readAllTabs(engines, context)
    return {content: [{type: 'text' as const, text: JSON.stringify(listing)}], structuredContent: listing}
  }

  function lookUp(engine: Usable, named: Named, context: ServerContext): Promise<Lookup> {
    return readTabs(engine, named, context).then(
      (answer) => {
        const read = readTabsAnswer(answer)
        if (read.tabs === null) return {engine, held: false, failure: {root: engine.row.root, error: read.failure}}
        return {engine, held: read.tabs.length > 0, failure: null}
      },
      (error: unknown) => ({engine, held: false, failure: {root: engine.row.root, error: errorText(error)}}),
    )
  }

  async function lookUpEverywhere(engines: Engines, named: Named, context: ServerContext): Promise<Lookup[]> {
    const asked = await Promise.all(engines.usable.map((engine) => lookUp(engine, named, context)))
    if (asked.some((lookup) => lookup.held) || asked.every((lookup) => lookup.failure === null)) return asked
    return Promise.all(
      asked.map((lookup) => (lookup.failure === null ? lookup : lookUp(lookup.engine, named, context))),
    )
  }

  async function tabOwner(named: Named, tab: string, context: ServerContext): Promise<Target> {
    const engines = await readEngines()
    const lookups = await lookUpEverywhere(engines, named, context)
    const [owner, other] = lookups.flatMap((lookup) => (lookup.held ? [lookup.engine] : []))
    const missed = [...engines.unreachable, ...lookups.flatMap((lookup) => lookup.failure ?? [])]
    if (owner === undefined && missed.length > 0)
      return {engine: null, failure: cliErrors.TAB_LOOKUP_FAILED({tab, named: silently(missed)})}
    if (owner === undefined && engines.usable.length === 0)
      return {engine: null, failure: cliErrors.NO_ENGINE_RUNNING({home})}
    if (owner === undefined) {
      const listing = await readAllTabs(engines, context)
      if (listing.unreachable.length > 0)
        return {engine: null, failure: cliErrors.TAB_LOOKUP_FAILED({tab, named: silently(listing.unreachable)})}
      return {engine: null, failure: cliErrors.HUB_TAB_NOT_OPEN({tab, open: openTabIds(listing.tabs)})}
    }
    if (other !== undefined)
      return {
        engine: null,
        failure: cliErrors.TAB_ON_TWO_ENGINES({tab, first: owner.row.root, second: other.row.root}),
      }
    return {engine: owner, failure: null}
  }

  async function target(named: Named, context: ServerContext): Promise<Target> {
    const id = named.tab ?? named.session
    if (id !== undefined) return tabOwner(named, id, context)
    const engines = await readEngines()
    const [only, second] = engines.usable
    if (only !== undefined && second === undefined) return {engine: only, failure: null}
    if (only !== undefined)
      return {
        engine: null,
        failure: cliErrors.TAB_NEEDED({roots: engines.usable.map((engine) => engine.row.root).join(', ')}),
      }
    if (engines.unreachable.length === 0) return {engine: null, failure: cliErrors.NO_ENGINE_RUNNING({home})}
    const silent = engines.unreachable.map((entry) => `${entry.root} (${entry.error})`).join('; ')
    return {engine: null, failure: cliErrors.NO_USABLE_RUNNER({named: silent})}
  }

  async function forward(
    params: CallParams,
    named: Named,
    context: ServerContext,
    resent = false,
  ): Promise<CallAnswer> {
    const picked = await target(named, context)
    if (picked.engine === null) return failed(picked.failure)
    const engine = picked.engine
    return callEngine(engine, params, context).catch((error: unknown): Promise<CallAnswer> | CallAnswer => {
      if (!resent && unrun(error)) return forward(params, named, context, true)
      const reason = {root: engine.row.root, reason: errorText(error)}
      return failed(resent ? cliErrors.CALL_RESENT_FAILED(reason) : cliErrors.CALL_FAILED(reason))
    })
  }

  async function callTool(params: CallParams, context: ServerContext) {
    if (!HUB_TOOLS.some((tool) => tool.name === params.name))
      return failed(cliErrors.HUB_TOOL_UNKNOWN({name: params.name}))
    const args = ArgumentsSchema.safeParse(params.arguments ?? {})
    if (!args.success) return failed(cliErrors.HUB_TAB_INVALID())
    const {tab, session} = args.data
    if (params.name === 'list_tabs' && tab === undefined && session === undefined) return listAllTabs(context)
    return forward(params, {tab, session}, context)
  }

  function hubServer(): McpServer {
    const server = new McpServer(
      {name: 'conciv', version: cliManifest.version},
      {capabilities: {tools: {listChanged: false}}, instructions: HUB_INSTRUCTIONS},
    )
    server.server.setRequestHandler('tools/list', () => ({
      tools: HUB_TOOLS.map((tool) => ({...tool, _meta: {'anthropic/alwaysLoad': true}})),
    }))
    server.server.setRequestHandler('tools/call', (request, context) => callTool(request.params, context))
    server.server.onerror = reportOffWire
    return server
  }

  const closedWire = Promise.withResolvers<void>()
  const served = serveStdio(hubServer, {onerror: reportOffWire, transport: watchedStdio(closedWire.resolve)})
  await untilAgentGone(closedWire.promise)
  await served.close()
  return {report: 'none', code: 0}
}

function openTabIds(tabs: readonly TabRow[]): string {
  return tabs.flatMap((row) => row.tab ?? []).join(', ')
}

function silently(entries: readonly Unreachable[]): string {
  return entries.map((entry) => `${entry.root} (${entry.error})`).join('; ')
}

function watchedStdio(closed: () => void): Transport {
  const wire = new StdioServerTransport()
  const watched: Transport = {
    start: () => wire.start(),
    send: (message) => wire.send(message),
    close: () => wire.close(),
  }
  wire.onmessage = (message) => watched.onmessage?.(message)
  wire.onerror = (error) => watched.onerror?.(error)
  wire.onclose = () => {
    closed()
    watched.onclose?.()
  }
  return watched
}

function untilAgentGone(closedWire: Promise<void>): Promise<void> {
  const {promise, resolve} = Promise.withResolvers<void>()
  const startedUnder = process.ppid
  const polled = setInterval(() => {
    if (process.ppid !== startedUnder) resolve()
  }, ORPHAN_POLL_MS)
  const stop = () => resolve()
  void closedWire.then(stop)
  for (const signal of SHUTDOWN_SIGNALS) process.once(signal, stop)
  return promise.finally(() => {
    clearInterval(polled)
    for (const signal of SHUTDOWN_SIGNALS) process.off(signal, stop)
  })
}

function reportOffWire(error: unknown): void {
  log.error({message: 'the hub hit an error no call answers', action: 'hub', error})
}

function engineVerdict(row: EngineRow, agent: InitHarnessId): Target {
  const mcp = loopbackMcpUrl(row)
  if (mcp.url === null) return {engine: null, failure: mcp.failure}
  const engineProtocol = row.hubProtocol ?? HUB_PROTOCOL
  if (engineProtocol > HUB_PROTOCOL)
    return {engine: null, failure: cliErrors.HUB_PROTOCOL_NEWER({engine: engineProtocol, hub: HUB_PROTOCOL, agent})}
  return {engine: {row, mcpUrl: mcp.url}, failure: null}
}

function causeChain(error: unknown, depth = 0): unknown[] {
  const cause = CauseSchema.safeParse(error)
  if (!cause.success || depth > 4) return [error]
  return [error, ...causeChain(cause.data.cause, depth + 1)]
}

function unrun(error: unknown): boolean {
  return causeChain(error).some((link) => UnrunSchema.safeParse(link).success)
}

function failed(error: EvlogError) {
  const text = error.fix === undefined ? error.message : `${error.message}\nfix: ${error.fix}`
  return {content: [{type: 'text' as const, text}], isError: true}
}
