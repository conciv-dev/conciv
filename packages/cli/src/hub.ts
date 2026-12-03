import {once} from 'node:events'
import {z} from 'zod'
import {uniqBy} from 'es-toolkit'
import {Duration, Effect, Exit, RcMap, Scope} from 'effect'
import {createMCPClient, type MCPClient} from '@tanstack/ai-mcp'
import {createMCPServer, type McpServer} from '@tanstack/ai-mcp/server'
import {serveMCPStdio} from '@tanstack/ai-mcp/server/stdio'
import {checkEngines, concivHome, HUB_PROTOCOL, type EngineRow} from '@conciv/home'
import {CONCIV_CLIENT_HEADER, CONCIV_ORIGIN_HEADER, SessionId} from '@conciv/types/chat-types'
import type {InitHarnessId} from '@conciv/types/harness-types'
import cliManifest from '../package.json' with {type: 'json'}
import type {CliOutcome} from './envelope.js'
import {ENGINE_READ_MS, errorText, homeRead} from './engine-read.js'
import {cliErrors} from '@conciv/errors'

const HUB_TOOLS = ['list_tabs', 'execute_typescript', 'discover_tools', 'wait_jobs']

const FALLBACK_DESCRIPTIONS: Record<string, string> = {
  list_tabs: 'List the open conciv tabs of every running conciv dev server on this machine.',
  execute_typescript: 'Run TypeScript in the sandbox of a running conciv dev server, on the tab passed as tab.',
  discover_tools: 'Typed signatures of the named capabilities of execute_typescript, on the tab passed as tab.',
  wait_jobs: 'Wait for the scripts execute_typescript answered as running, on the tab passed as tab.',
}

const FALLBACK_SCHEMA: {type: 'object'; properties: {tab: {type: 'string'}}; additionalProperties: boolean} = {
  type: 'object',
  properties: {tab: {type: 'string'}},
  additionalProperties: true,
}

const LOOPBACK_HOSTS: readonly string[] = ['127.0.0.1', '[::1]', 'localhost']

const CLIENT_IDLE = Duration.minutes(5)

const ArgumentsSchema = z.object({tab: SessionId.optional()}).loose()

const TabsAnswerSchema = z.object({structuredContent: z.object({tabs: z.array(z.unknown())})})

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

type CallParams = {name: string; arguments?: Record<string, unknown>}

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
  const scope = await Effect.runPromise(Scope.make())
  const clients = await Effect.runPromise(
    RcMap.make({
      lookup: (url: string) =>
        Effect.acquireRelease(
          Effect.tryPromise({
            try: () => createMCPClient({transport: {type: 'http', url, headers}}),
            catch: (error) => error,
          }),
          (client) => Effect.promise(() => client.close()),
        ),
      idleTimeToLive: CLIENT_IDLE,
    }).pipe(Scope.provide(scope)),
  )

  function withClient<Value>(url: string, run: (client: MCPClient) => Promise<Value>): Promise<Value> {
    return Effect.runPromise(
      RcMap.get(clients, url).pipe(
        Effect.flatMap((client) => Effect.tryPromise({try: () => run(client), catch: (error) => error})),
        Effect.scoped,
      ),
    ).catch(async (error: unknown) => {
      await Effect.runPromise(RcMap.invalidate(clients, url))
      throw error
    })
  }

  function callEngine(engine: Usable, params: CallParams, context?: CallContext) {
    const progressToken = context?.mcpReq._meta?.progressToken
    return withClient(engine.mcpUrl, (client) =>
      client.request(
        {method: 'tools/call', params},
        {
          ...(context === undefined ? {} : {signal: context.mcpReq.signal}),
          ...(progressToken === undefined || context === undefined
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

  async function listTools() {
    const {usable} = await readEngines()
    const listed = await Promise.all(
      usable.map((engine) =>
        withClient(engine.mcpUrl, (client) => client.request({method: 'tools/list'})).then(
          (answer) => answer.tools,
          () => [],
        ),
      ),
    )
    const merged = uniqBy(
      listed.flat().filter((tool) => HUB_TOOLS.includes(tool.name)),
      (tool) => tool.name,
    )
    return {
      tools: HUB_TOOLS.map(
        (name) =>
          merged.find((tool) => tool.name === name) ?? {
            name,
            description: FALLBACK_DESCRIPTIONS[name] ?? name,
            inputSchema: FALLBACK_SCHEMA,
          },
      ),
    }
  }

  async function listAllTabs() {
    const engines = await readEngines()
    if (engines.usable.length === 0 && engines.unreachable.length === 0)
      return failed(cliErrors.NO_ENGINE_RUNNING({home}).message)
    const answers = await Promise.all(
      engines.usable.map((engine) =>
        callEngine(engine, {name: 'list_tabs', arguments: {}}).then(
          (answer) => ({tabs: TabsAnswerSchema.safeParse(answer).data?.structuredContent.tabs ?? [], failure: null}),
          (error: unknown) => ({tabs: [], failure: {root: engine.row.root, error: errorText(error)}}),
        ),
      ),
    )
    const listing = {
      tabs: answers.flatMap((answer) => answer.tabs),
      unreachable: [...engines.unreachable, ...answers.flatMap((answer) => answer.failure ?? [])],
    }
    return {content: [{type: 'text' as const, text: JSON.stringify(listing)}], structuredContent: listing}
  }

  async function tabOwner(engines: Engines, tab: SessionId): Promise<Target> {
    const answers = await Promise.all(
      engines.usable.map((engine) =>
        callEngine(engine, {name: 'list_tabs', arguments: {tab}}).then(
          (answer) =>
            (TabsAnswerSchema.safeParse(answer).data?.structuredContent.tabs.length ?? 0) > 0 ? [engine] : [],
          () => [],
        ),
      ),
    )
    const [owner, other] = answers.flat()
    if (owner === undefined) return {engine: null, failure: cliErrors.HUB_TAB_NOT_OPEN({tab}).message}
    if (other !== undefined)
      return {
        engine: null,
        failure: cliErrors.TAB_ON_TWO_ENGINES({tab, first: owner.row.root, second: other.row.root}).message,
      }
    return {engine: owner, failure: null}
  }

  async function target(tab: SessionId | undefined): Promise<Target> {
    const engines = await readEngines()
    if (tab !== undefined) return tabOwner(engines, tab)
    const [first] = engines.usable
    if (first !== undefined) return {engine: first, failure: null}
    if (engines.unreachable.length === 0) return {engine: null, failure: cliErrors.NO_ENGINE_RUNNING({home}).message}
    const named = engines.unreachable.map((entry) => `${entry.root} (${entry.error})`).join('; ')
    return {engine: null, failure: cliErrors.NO_USABLE_RUNNER({named}).message}
  }

  async function forward(
    params: CallParams,
    tab: SessionId | undefined,
    context: CallContext,
    resent = false,
  ): Promise<CallAnswer> {
    const picked = await target(tab)
    if (picked.engine === null) return failed(picked.failure)
    const engine = picked.engine
    return callEngine(engine, params, context).catch((error: unknown): Promise<CallAnswer> | CallAnswer => {
      if (!resent && unrun(error)) return forward(params, tab, context, true)
      return failed(cliErrors.CALL_FAILED({root: engine.row.root, reason: errorText(error)}).message)
    })
  }

  async function callTool(params: CallParams, context: CallContext) {
    if (!HUB_TOOLS.includes(params.name)) return failed(cliErrors.HUB_TOOL_UNKNOWN({name: params.name}).message)
    const args = ArgumentsSchema.safeParse(params.arguments ?? {})
    if (!args.success) return failed(cliErrors.HUB_TAB_INVALID().message)
    if (params.name === 'list_tabs' && args.data.tab === undefined) return listAllTabs()
    return forward(params, args.data.tab, context)
  }

  function serveTools(server: McpServer): void {
    server.server.registerCapabilities({tools: {}})
    server.server.setRequestHandler('tools/list', () => listTools())
    server.server.setRequestHandler('tools/call', (request, context) => callTool(request.params, context))
  }

  const server = createMCPServer({
    name: 'conciv-hub',
    version: cliManifest.version,
    sessions: 'stateless',
    setup: serveTools,
  })
  const served = serveMCPStdio(server)
  await once(process.stdin, 'end')
  await served.close()
  await Effect.runPromise(Scope.close(scope, Exit.void))
  return {report: 'none', code: 0}
}

function engineVerdict(row: EngineRow, agent: InitHarnessId): Target {
  const mcpUrl = row.mcpUrl
  if (mcpUrl === null) return {engine: null, failure: cliErrors.NO_MCP_URL({root: row.root}).message}
  if (!URL.canParse(mcpUrl) || !LOOPBACK_HOSTS.includes(new URL(mcpUrl).hostname))
    return {engine: null, failure: cliErrors.MCP_NOT_LOOPBACK({root: row.root}).message}
  const engineProtocol = row.hubProtocol ?? HUB_PROTOCOL
  if (engineProtocol > HUB_PROTOCOL)
    return {
      engine: null,
      failure: cliErrors.HUB_PROTOCOL_NEWER({engine: engineProtocol, hub: HUB_PROTOCOL, agent}).message,
    }
  return {engine: {row, mcpUrl}, failure: null}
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
