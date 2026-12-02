import {once} from 'node:events'
import {z} from 'zod'
import {log} from 'evlog'
import {
  fromJsonSchema,
  SdkHttpError,
  type CallToolResult,
  type JsonSchemaType,
  type RequestOptions,
  type Tool,
} from '@modelcontextprotocol/client'
import {createMCPServer, type McpServer} from '@tanstack/ai-mcp/server'
import {serveMCPStdio} from '@tanstack/ai-mcp/server/stdio'
import {concivHome} from '@conciv/home'
import {
  DISCOVER_TOOL_NAME,
  EXECUTE_TOOL_NAME,
  LIST_TABS_TOOL_NAME,
  WAIT_JOBS_TOOL_NAME,
} from '@conciv/protocol/execute-schemas'
import {SessionId} from '@conciv/types/chat-types'
import type {InitHarnessId} from '@conciv/types/harness-types'
import cliManifest from '../package.json' with {type: 'json'}
import type {CliOutcome} from './envelope.js'
import {ENGINE_READ_MS, errorText, makeEngineReach, unreachableText, type Usable} from './engine-read.js'
import {causeFrom, cliErrors} from '@conciv/errors'

const TabArgsSchema = z.object({tab: SessionId.optional()}).loose()

const NoArgsSchema = z.object({})

const EngineInputSchema = z.custom<JsonSchemaType>((value) => typeof value === 'object' && value !== null)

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

type CallContext = {
  mcpReq: {
    signal: AbortSignal
    _meta?: {progressToken?: string | number}
    notify: (notification: {method: 'notifications/progress'; params: Record<string, unknown>}) => Promise<void>
  }
}

export async function runHub(env: NodeJS.ProcessEnv, agent: InitHarnessId): Promise<CliOutcome> {
  const home = concivHome({env})
  const reach = makeEngineReach(home, agent)
  const {readEngines, clientFor, dropClient, tabsOn} = reach
  const targets = new Map<SessionId | null, Promise<Usable>>()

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
    const merged = await reach.listAllTabs()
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
          inputSchema: tool === undefined ? TabArgsSchema : fromJsonSchema(EngineInputSchema.parse(tool.inputSchema)),
        },
        async (args, ctx) => forward(name, TabArgsSchema.parse(args), ctx),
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
  await reach.close()
  return {report: 'none', code: 0}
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

function logHub(message: string, error: unknown): void {
  log.error({action: 'conciv mcp', message, error: errorText(error)})
}
