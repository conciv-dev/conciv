import {Effect} from 'effect'
import {aiErrors} from '@conciv/errors'
import {Hono} from 'hono'
import {z} from 'zod'
import {defineTool} from '@conciv/types/chat-tool-types'
import {failureText, safeStringify, type CodeReply, type EngineStaleness} from '@conciv/protocol'
import {HTTPException} from 'hono/http-exception'
import {
  CONCIV_CLAUDE_SESSION_HEADER,
  CONCIV_SESSION_HEADER,
  isHarnessSessionId,
  isSessionId,
  SessionId,
  type HarnessSessionId,
} from '@conciv/types/chat-types'
import corePackage from '../../../package.json' with {type: 'json'}
import type {CodeCapability, ToolCatalog} from '../../backend-defaults.js'
import {createMCPServer, DISCOVER_DESCRIPTION, nestedInput} from '../../ai.js'
import {loopbackHostAllowlist} from '../lib/cors.js'
import {callTrace} from './call-trace.js'
import {
  admit,
  admitCaller,
  failedReply,
  openCodeSession,
  refusedReply,
  type CallDeps,
  type CallKind,
  type CallRequest,
  type CodeSession,
} from './call-session.js'
import {executeDescription, LIST_TABS_DESCRIPTION, TAB_DESCRIPTION} from './mcp-descriptions.js'
import {WaitJobsInputSchema, WAIT_JOBS_DESCRIPTION, WAIT_JOBS_TOOL_NAME} from '../../code-mode-job.js'
import {EXECUTE_TOOL_NAME, ExecuteInputSchema} from '@conciv/protocol/execute-schemas'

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

const DISCOVER_TOOL_NAME = 'discover_tools'

const LIST_TABS_TOOL_NAME = 'list_tabs'

const TabSchema = SessionId.brand<'ConcivSessionId', 'inout'>().optional().describe(TAB_DESCRIPTION)

const ExecuteToolSchema = ExecuteInputSchema.extend({tab: TabSchema})

const DiscoverToolSchema = z.object({toolNames: z.array(z.string()), tab: TabSchema})

const WaitJobsToolSchema = WaitJobsInputSchema.extend({tab: TabSchema})

const ListTabsToolSchema = z.object({tab: TabSchema})

const DirectArgsSchema = z.object({tab: TabSchema, input: z.unknown()})

export type McpVars = {mcp: CallDeps}

type InSession = (
  tab: SessionId | undefined,
  kind: CallKind,
  run: (code: CodeSession) => Promise<CodeReply>,
) => Promise<CodeReply>

function sandboxTools(catalog: ToolCatalog, staleness: EngineStaleness, inSession: InSession) {
  if (catalog.inventory === null) return []
  return [
    defineTool({
      name: EXECUTE_TOOL_NAME,
      description: executeDescription(catalog.inventory, staleness),
      inputSchema: ExecuteToolSchema,
    }).server((args) => inSession(args.tab, 'act', (code) => code.execute(args.typescriptCode))),
    defineTool({name: DISCOVER_TOOL_NAME, description: DISCOVER_DESCRIPTION, inputSchema: DiscoverToolSchema}).server(
      (args) => inSession(args.tab, 'act', (code) => code.discover(args.toolNames)),
    ),
    defineTool({name: WAIT_JOBS_TOOL_NAME, description: WAIT_JOBS_DESCRIPTION, inputSchema: WaitJobsToolSchema}).server(
      (args) => inSession(args.tab, 'read', (code) => code.wait(args.jobs)),
    ),
  ]
}

function listTabsTool(deps: CallDeps, request: CallRequest) {
  return defineTool({
    name: LIST_TABS_TOOL_NAME,
    description: LIST_TABS_DESCRIPTION,
    inputSchema: ListTabsToolSchema,
  }).server(async (args) => {
    const refusal = await admitCaller(deps, request)
    if (refusal !== null) return refusedReply(refusal)
    const tabs = await deps.tabRows(args.tab)
    return {content: [{type: 'text', text: safeStringify({tabs})}], structuredContent: {tabs}}
  })
}

function engineTools(deps: CallDeps, catalog: ToolCatalog, staleness: EngineStaleness, request: CallRequest) {
  const inSession: InSession = (tab, kind, run) =>
    admit(deps, request, tab, kind)
      .then(async (admitted) =>
        typeof admitted === 'string' ? refusedReply(admitted) : run(await openCodeSession(deps, admitted, request)),
      )
      .catch((error: unknown) => {
        deps.runtime.runFork(Effect.logWarning('[mcp] a tool call failed outside its tool', {error}))
        return failedReply(error)
      })
  const directTool = (capability: CodeCapability) =>
    Effect.try({
      try: () =>
        defineTool({
          name: capability.name,
          description: capability.description,
          inputSchema: nestedInput(capability.inputSchema, {type: 'string', description: TAB_DESCRIPTION}),
        }).server((args) => {
          const parsed = DirectArgsSchema.safeParse(args)
          if (!parsed.success) return failedReply(parsed.error)
          return inSession(parsed.data.tab, 'act', (code) => code.direct(capability.name, parsed.data.input))
        }),
      catch: (cause) => aiErrors.TOOL_SCHEMA_UNREADABLE({tool: capability.name, reason: failureText(cause)}),
    })
  const [directTools, leftOut] = Effect.runSync(Effect.partition(catalog.direct, directTool))
  deps.runtime.runFork(
    Effect.forEach([...catalog.leftOut, ...leftOut], (error) =>
      Effect.logError('[mcp] a tool is left out of the tool list', {code: error.code, error}),
    ),
  )
  return [...sandboxTools(catalog, staleness, inSession), ...directTools, listTabsTool(deps, request)]
}

const app = new Hono<{Variables: McpVars}>().post('/', async (c) => {
  if (loopbackHostAllowlist(c.req.header('host') ?? null).length === 0) return c.text('forbidden host', 403)
  const deps = c.var.mcp
  const request: CallRequest = {
    header: sessionIdFromHeaders(c.req.raw.headers),
    nativeId: nativeIdFromHeaders(c.req.raw.headers),
    trace: callTrace((name) => c.req.raw.headers.get(name), deps.ids),
    signal: c.req.raw.signal,
  }
  const [catalog, staleness] = await Promise.all([deps.catalog(), deps.staleness()])
  const server = createMCPServer({
    name: 'conciv',
    version: corePackage.version,
    tools: engineTools(deps, catalog, staleness, request),
    onerror: (error) => deps.runtime.runFork(Effect.logError('[mcp] the MCP server failed', {error})),
  })
  return server.handle(c.req.raw)
})

export default app
