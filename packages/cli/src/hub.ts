import {once} from 'node:events'
import {z} from 'zod'
import {log} from 'evlog'
import type {MCPClient} from '@tanstack/ai-mcp'
import {McpServer, type ServerContext, type Tool} from '@modelcontextprotocol/server'
import {serveStdio} from '@modelcontextprotocol/server/stdio'
import {checkEngines, concivHome, HUB_PROTOCOL, type EngineRow} from '@conciv/home'
import {CONCIV_CLAUDE_SESSION_HEADER, CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER} from '@conciv/types/chat-types'
import {BrowserTabId} from '@conciv/protocol/schema/browser-tab'
import {initContributions} from '@conciv/harness/init/registry'
import type {InitHarnessId} from '@conciv/types/harness-types'
import cliManifest from '../package.json' with {type: 'json'}
import type {CliOutcome} from './envelope.js'
import {
  ENGINE_READ_MS,
  errorText,
  homeRead,
  loopbackMcpUrl,
  readTabsAnswer,
  rootSignIns,
  withEngineMcp,
  withSignIns,
} from './engine-read.js'
import {cliErrors} from '@conciv/errors'

const NO_TIMEOUT_MS = 2 ** 31 - 1

const TAB_INPUT = {
  type: 'string',
  description:
    'The tab to act in: a tab id list_tabs listed. Leave it out when one conciv dev server is running, to act outside any tab.',
}

const HUB_TOOLS: readonly Tool[] = [
  {
    name: 'list_tabs',
    description:
      "List the conciv browser tabs of the running app: the live pages running the conciv widget, on every conciv dev server on this machine, one row per browser tab with the session its widget shows, and the servers this hub cannot reach with why. A row carries instructions only when its project set its own; follow them on every call into that tab. Each row says who opened its page: opener agent for a browser an agent drives, opener user for the user's own. A page not signed in to its dev server yet is listed with state unauthorized and authorize, the step that signs it in with a link to open in a new tab of that browser; with no page open, signIn gives that step for each dev server.",
    inputSchema: {type: 'object', properties: {tab: {type: 'string', description: 'List only this tab.'}}},
  },
  {
    name: 'execute_typescript',
    description:
      'Run TypeScript in the conciv sandbox of the running app, acting in the conciv browser tab passed as tab. Every capability is an async external_* function; call discover_tools first for their typed signatures. A script still running is answered as a job to read with wait_jobs.',
    inputSchema: {
      type: 'object',
      properties: {typescriptCode: {type: 'string', description: 'The script; return its result.'}, tab: TAB_INPUT},
      required: ['typescriptCode'],
    },
  },
  {
    name: 'discover_tools',
    description:
      'Look up conciv sandbox capabilities of the running app: the TypeScript signature, description and declared errors of each named capability of execute_typescript, in the tab passed as tab. Pass an empty toolNames to list every capability by name, grouped by namespace, with its one-line summary and no signature; then ask for the ones you need by name.',
    inputSchema: {
      type: 'object',
      properties: {toolNames: {type: 'array', items: {type: 'string'}}, tab: TAB_INPUT},
      required: ['toolNames'],
    },
  },
  {
    name: 'wait_jobs',
    description:
      'Wait for conciv background jobs: the jobs execute_typescript answered as running, in the tab passed as tab, and return each one that finished.',
    inputSchema: {
      type: 'object',
      properties: {jobs: {type: 'array', items: {type: 'string'}}, tab: TAB_INPUT},
    },
  },
]

const HUB_INSTRUCTIONS =
  "Use these conciv tools to see and drive the running app: its live pages with the conciv widget (conciv browser tabs), and the conciv dev server's logs, runs and background jobs. Use them instead of the conciv CLI or a scripted browser. Order: call list_tabs first to find the tab; it also returns a project's own instructions when the project set any. Then call discover_tools with that tab for the typed signatures of the sandbox capabilities you need, and execute_typescript with that tab to run a script that calls them. A script that is still running comes back as a job; read it with wait_jobs. Pass tab on every call when more than one conciv dev server runs."

const ArgumentsSchema = z.object({tab: BrowserTabId.optional()}).loose()

const CauseSchema = z.object({cause: z.unknown()})

const UnrunSchema = z.union([
  z.object({code: z.literal('ECONNREFUSED')}),
  z.object({code: z.literal(401)}),
  z.object({status: z.literal(401)}),
])

type Usable = {row: EngineRow; mcpUrl: string}

type CallAnswer = Awaited<ReturnType<MCPClient['callTool']>>

type Unreachable = {root: string; error: string}

type Engines = {usable: Usable[]; unreachable: Unreachable[]}

type Target = {engine: Usable; failure: null} | {engine: null; failure: string}

type Lookup = {owner: Usable | null; failure: Unreachable | null}

type CallParams = {name: string; arguments?: Record<string, unknown>}

export async function runHub(env: NodeJS.ProcessEnv, agent: InitHarnessId): Promise<CliOutcome> {
  const home = concivHome({env})
  const sessionVariable = initContributions[agent].hub?.sessionEnv
  const nativeId = sessionVariable === undefined ? '' : (env[sessionVariable]?.trim() ?? '')
  const headers = {
    [CONCIV_ORIGIN_HEADER]: 'hub',
    [CONCIV_CLIENT_HEADER]: agent,
    ...(nativeId === '' ? {} : {[CONCIV_CLAUDE_SESSION_HEADER]: nativeId}),
  }

  function callEngine(engine: Usable, params: CallParams, context: ServerContext, timeout = NO_TIMEOUT_MS) {
    const progressToken = context.mcpReq._meta?.progressToken
    const signal = AbortSignal.any([context.mcpReq.signal, AbortSignal.timeout(timeout)])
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
          verdict.engine === null ? [{root: row.root, error: verdict.failure}] : [],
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

  async function listAllTabs(context: ServerContext) {
    const engines = await readEngines()
    if (engines.usable.length === 0 && engines.unreachable.length === 0)
      return failed(cliErrors.NO_ENGINE_RUNNING({home}).message)
    const answers = await Promise.all(
      engines.usable.map((engine) =>
        readTabs(engine, {}, context).then(
          (answer) => {
            const read = readTabsAnswer(answer)
            if (read.tabs === null) return {tabs: [], signIn: [], failure: {root: engine.row.root, error: read.failure}}
            return {tabs: read.tabs, signIn: rootSignIns(engine.row.root, read), failure: null}
          },
          (error: unknown) => ({tabs: [], signIn: [], failure: {root: engine.row.root, error: errorText(error)}}),
        ),
      ),
    )
    const listing = withSignIns({
      tabs: answers.flatMap((answer) => answer.tabs),
      unreachable: [...engines.unreachable, ...answers.flatMap((answer) => answer.failure ?? [])],
      signIn: answers.flatMap((answer) => answer.signIn),
    })
    return {content: [{type: 'text' as const, text: JSON.stringify(listing)}], structuredContent: listing}
  }

  function lookUp(engine: Usable, tab: BrowserTabId, context: ServerContext): Promise<Lookup> {
    return readTabs(engine, {tab}, context).then(
      (answer) => {
        const read = readTabsAnswer(answer)
        if (read.tabs === null) return {owner: null, failure: {root: engine.row.root, error: read.failure}}
        return {owner: read.tabs.length > 0 ? engine : null, failure: null}
      },
      (error: unknown) => ({owner: null, failure: {root: engine.row.root, error: errorText(error)}}),
    )
  }

  async function tabOwner(engines: Engines, tab: BrowserTabId, context: ServerContext): Promise<Target> {
    const lookups = await Promise.all(engines.usable.map((engine) => lookUp(engine, tab, context)))
    const [owner, other] = lookups.flatMap((lookup) => lookup.owner ?? [])
    const missed = [...engines.unreachable, ...lookups.flatMap((lookup) => lookup.failure ?? [])]
    if (owner === undefined && missed.length > 0) {
      const named = missed.map((entry) => `${entry.root} (${entry.error})`).join('; ')
      return {engine: null, failure: cliErrors.TAB_LOOKUP_FAILED({tab, named}).message}
    }
    if (owner === undefined && engines.usable.length === 0)
      return {engine: null, failure: cliErrors.NO_ENGINE_RUNNING({home}).message}
    if (owner === undefined) return {engine: null, failure: cliErrors.HUB_TAB_NOT_OPEN({tab}).message}
    if (other !== undefined)
      return {
        engine: null,
        failure: cliErrors.TAB_ON_TWO_ENGINES({tab, first: owner.row.root, second: other.row.root}).message,
      }
    return {engine: owner, failure: null}
  }

  async function target(tab: BrowserTabId | undefined, context: ServerContext): Promise<Target> {
    const engines = await readEngines()
    if (tab !== undefined) return tabOwner(engines, tab, context)
    const [only, second] = engines.usable
    if (only !== undefined && second === undefined) return {engine: only, failure: null}
    if (only !== undefined)
      return {
        engine: null,
        failure: cliErrors.TAB_NEEDED({roots: engines.usable.map((engine) => engine.row.root).join(', ')}).message,
      }
    if (engines.unreachable.length === 0) return {engine: null, failure: cliErrors.NO_ENGINE_RUNNING({home}).message}
    const named = engines.unreachable.map((entry) => `${entry.root} (${entry.error})`).join('; ')
    return {engine: null, failure: cliErrors.NO_USABLE_RUNNER({named}).message}
  }

  async function forward(
    params: CallParams,
    tab: BrowserTabId | undefined,
    context: ServerContext,
    resent = false,
  ): Promise<CallAnswer> {
    const picked = await target(tab, context)
    if (picked.engine === null) return failed(picked.failure)
    const engine = picked.engine
    return callEngine(engine, params, context).catch((error: unknown): Promise<CallAnswer> | CallAnswer => {
      if (!resent && unrun(error)) return forward(params, tab, context, true)
      const reason = {root: engine.row.root, reason: errorText(error)}
      return failed((resent ? cliErrors.CALL_RESENT_FAILED(reason) : cliErrors.CALL_FAILED(reason)).message)
    })
  }

  async function callTool(params: CallParams, context: ServerContext) {
    if (!HUB_TOOLS.some((tool) => tool.name === params.name))
      return failed(cliErrors.HUB_TOOL_UNKNOWN({name: params.name}).message)
    const args = ArgumentsSchema.safeParse(params.arguments ?? {})
    if (!args.success) return failed(cliErrors.HUB_TAB_INVALID().message)
    if (params.name === 'list_tabs' && args.data.tab === undefined) return listAllTabs(context)
    return forward(params, args.data.tab, context)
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

  const served = serveStdio(hubServer, {onerror: reportOffWire})
  await once(process.stdin, 'end')
  await served.close()
  return {report: 'none', code: 0}
}

function reportOffWire(error: unknown): void {
  log.error({message: 'the hub hit an error no call answers', action: 'hub', error})
}

function engineVerdict(row: EngineRow, agent: InitHarnessId): Target {
  const mcp = loopbackMcpUrl(row)
  if (mcp.url === null) return {engine: null, failure: mcp.failure}
  const engineProtocol = row.hubProtocol ?? HUB_PROTOCOL
  if (engineProtocol > HUB_PROTOCOL)
    return {
      engine: null,
      failure: cliErrors.HUB_PROTOCOL_NEWER({engine: engineProtocol, hub: HUB_PROTOCOL, agent}).message,
    }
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

function failed(text: string) {
  return {content: [{type: 'text' as const, text}], isError: true}
}
