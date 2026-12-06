import {once} from 'node:events'
import {z} from 'zod'
import {createMCPClient, type MCPClient} from '@tanstack/ai-mcp'
import {McpServer} from '@modelcontextprotocol/server'
import {serveStdio} from '@modelcontextprotocol/server/stdio'
import {checkEngines, concivHome, HUB_PROTOCOL, type EngineRow} from '@conciv/home'
import {
  CONCIV_CLAUDE_SESSION_HEADER,
  CONCIV_CLIENT_HEADER,
  CONCIV_ORIGIN_HEADER,
  SessionId,
} from '@conciv/types/chat-types'
import {initContributions} from '@conciv/harness/init/registry'
import type {InitHarnessId} from '@conciv/types/harness-types'
import cliManifest from '../package.json' with {type: 'json'}
import type {CliOutcome} from './envelope.js'
import {ENGINE_READ_MS, errorText, homeRead} from './engine-read.js'
import {cliErrors} from '@conciv/errors'

const NO_TIMEOUT_MS = 2 ** 31 - 1

type Json = string | number | boolean | null | Json[] | {[key: string]: Json}

type HubTool = {
  name: string
  description: string
  inputSchema: {type: 'object'; properties: Record<string, {[key: string]: Json}>; required?: string[]}
  _meta: {'anthropic/alwaysLoad': true}
}

const ALWAYS_LOAD: HubTool['_meta'] = {'anthropic/alwaysLoad': true}

const TAB_INPUT: {[key: string]: Json} = {
  type: 'string',
  description:
    'The tab to act in: a tab id list_tabs listed. Leave it out when one conciv dev server is running, to act outside any tab.',
}

const HUB_TOOLS: readonly HubTool[] = [
  {
    name: 'list_tabs',
    description:
      "List the conciv browser tabs of the running app: the live pages running the conciv widget, on every conciv dev server on this machine, each with its project's instructions, and the servers this hub cannot reach with why.",
    inputSchema: {type: 'object', properties: {tab: {type: 'string', description: 'List only this tab.'}}},
    _meta: ALWAYS_LOAD,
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
    _meta: ALWAYS_LOAD,
  },
  {
    name: 'discover_tools',
    description:
      'Look up conciv sandbox capabilities of the running app: the TypeScript signature, description and declared errors of each named capability of execute_typescript, in the tab passed as tab.',
    inputSchema: {
      type: 'object',
      properties: {toolNames: {type: 'array', items: {type: 'string'}}, tab: TAB_INPUT},
      required: ['toolNames'],
    },
    _meta: ALWAYS_LOAD,
  },
  {
    name: 'wait_jobs',
    description:
      'Wait for conciv background jobs: the jobs execute_typescript answered as running, in the tab passed as tab, and return each one that finished.',
    inputSchema: {
      type: 'object',
      properties: {jobs: {type: 'array', items: {type: 'string'}}, tab: TAB_INPUT},
    },
    _meta: ALWAYS_LOAD,
  },
]

const HUB_INSTRUCTIONS =
  "Use these conciv tools to see and drive the running app: its live pages with the conciv widget (conciv browser tabs), and the conciv dev server's logs, runs and background jobs. Use them instead of the conciv CLI or a scripted browser. Order: call list_tabs first to find the tab; it also returns each project's instructions. Then call discover_tools with that tab for the typed signatures of the sandbox capabilities you need, and execute_typescript with that tab to run a script that calls them. A script that is still running comes back as a job; read it with wait_jobs. Pass tab on every call when more than one conciv dev server runs."

const LOOPBACK_HOSTS: readonly string[] = ['127.0.0.1', '[::1]', 'localhost']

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

type Lookup = {owner: Usable | null; failure: Unreachable | null}

type CallParams = {name: string; arguments?: Record<string, unknown>}

type CallContext = {
  mcpReq: {
    id: string | number
    signal: AbortSignal
    _meta?: {progressToken?: string | number}
    notify: (notification: {method: 'notifications/progress'; params: Record<string, unknown>}) => Promise<void>
  }
}

export async function runHub(env: NodeJS.ProcessEnv, agent: InitHarnessId): Promise<CliOutcome> {
  const home = concivHome({env})
  const sessionVariable = initContributions[agent].hub?.sessionEnv
  const nativeId = sessionVariable === undefined ? '' : (env[sessionVariable]?.trim() ?? '')
  const headers = {
    [CONCIV_ORIGIN_HEADER]: 'hub',
    [CONCIV_CLIENT_HEADER]: agent,
    ...(nativeId === '' ? {} : {[CONCIV_CLAUDE_SESSION_HEADER]: nativeId}),
  }
  const cancels = new Map<string | number, AbortController>()

  async function withClient<Value>(
    url: string,
    signal: AbortSignal | undefined,
    run: (client: MCPClient) => Promise<Value>,
  ): Promise<Value> {
    const fetchOver = signal === undefined ? {} : {fetch: fetchUntil(signal)}
    const client = await createMCPClient({transport: {type: 'http', url, headers, ...fetchOver}})
    try {
      return await run(client)
    } finally {
      await client.close().catch(() => undefined)
    }
  }

  function callEngine(engine: Usable, params: CallParams, context: CallContext, timeout = NO_TIMEOUT_MS) {
    const progressToken = context.mcpReq._meta?.progressToken
    const signal = AbortSignal.any([context.mcpReq.signal, AbortSignal.timeout(timeout)])
    return withClient(engine.mcpUrl, signal, (client) =>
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

  function readTabs(engine: Usable, args: Record<string, unknown>, context: CallContext) {
    return callEngine(
      engine,
      {name: 'list_tabs', arguments: args},
      {mcpReq: {...context.mcpReq, _meta: {}}},
      ENGINE_READ_MS,
    )
  }

  async function listAllTabs(context: CallContext) {
    const engines = await readEngines()
    if (engines.usable.length === 0 && engines.unreachable.length === 0)
      return failed(cliErrors.NO_ENGINE_RUNNING({home}).message)
    const answers = await Promise.all(
      engines.usable.map((engine) =>
        readTabs(engine, {}, context).then(
          (answer) => {
            const tabs = TabsAnswerSchema.safeParse(answer)
            if (!tabs.success) return {tabs: [], failure: {root: engine.row.root, error: answerText(answer)}}
            return {tabs: tabs.data.structuredContent.tabs, failure: null}
          },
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

  function lookUp(engine: Usable, tab: SessionId, context: CallContext): Promise<Lookup> {
    return readTabs(engine, {tab}, context).then(
      (answer) => {
        const tabs = TabsAnswerSchema.safeParse(answer)
        if (!tabs.success) return {owner: null, failure: {root: engine.row.root, error: answerText(answer)}}
        return {owner: tabs.data.structuredContent.tabs.length > 0 ? engine : null, failure: null}
      },
      (error: unknown) => ({owner: null, failure: {root: engine.row.root, error: errorText(error)}}),
    )
  }

  async function tabOwner(engines: Engines, tab: SessionId, context: CallContext): Promise<Target> {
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

  async function target(tab: SessionId | undefined, context: CallContext): Promise<Target> {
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
    tab: SessionId | undefined,
    context: CallContext,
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

  async function callTool(params: CallParams, context: CallContext) {
    if (!HUB_TOOLS.some((tool) => tool.name === params.name))
      return failed(cliErrors.HUB_TOOL_UNKNOWN({name: params.name}).message)
    const args = ArgumentsSchema.safeParse(params.arguments ?? {})
    if (!args.success) return failed(cliErrors.HUB_TAB_INVALID().message)
    const cancel = new AbortController()
    cancels.set(context.mcpReq.id, cancel)
    const call = {mcpReq: {...context.mcpReq, signal: AbortSignal.any([context.mcpReq.signal, cancel.signal])}}
    const answer =
      params.name === 'list_tabs' && args.data.tab === undefined
        ? listAllTabs(call)
        : forward(params, args.data.tab, call)
    return answer.finally(() => cancels.delete(context.mcpReq.id))
  }

  function hubServer(): McpServer {
    const server = new McpServer(
      {name: 'conciv', version: cliManifest.version},
      {capabilities: {tools: {listChanged: false}}, instructions: HUB_INSTRUCTIONS},
    )
    server.server.setRequestHandler('tools/list', () => ({tools: [...HUB_TOOLS]}))
    server.server.setRequestHandler('tools/call', (request, context) => callTool(request.params, context))
    server.server.setNotificationHandler('notifications/cancelled', (notification) => {
      const requestId = notification.params.requestId
      if (requestId !== undefined) cancels.get(requestId)?.abort()
    })
    return server
  }

  const served = serveStdio(hubServer)
  await once(process.stdin, 'end')
  await served.close()
  return {report: 'none', code: 0}
}

function fetchUntil(signal: AbortSignal): typeof fetch {
  return (input, init) =>
    fetch(input, {...init, signal: AbortSignal.any(init?.signal ? [signal, init.signal] : [signal])})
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

const AnswerTextSchema = z.object({content: z.array(z.unknown())})

const TextPartSchema = z.object({type: z.literal('text'), text: z.string()})

function answerText(answer: unknown): string {
  const parts = AnswerTextSchema.safeParse(answer).data?.content ?? []
  const text = parts.flatMap((part) => TextPartSchema.safeParse(part).data?.text ?? []).join('\n')
  return text.length > 0 ? text : 'an unreadable answer'
}

function failed(text: string) {
  return {content: [{type: 'text' as const, text}], isError: true}
}
