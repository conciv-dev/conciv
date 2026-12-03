import {Effect} from 'effect'
import {Hono} from 'hono'
import {z} from 'zod'
import {defineTool} from '@conciv/types/chat-tool-types'
import {safeStringify, type CodeReply, type EngineStaleness} from '@conciv/protocol'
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
import type {ToolCatalog} from '../../backend-defaults.js'
import {createMCPServer, DISCOVER_DESCRIPTION} from '../../ai.js'
import {loopbackHostAllowlist} from '../lib/cors.js'
import {callTrace} from './call-trace.js'
import {
  callerRefusal,
  callSession,
  failedReply,
  runInSession,
  type CallDeps,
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

const TabSchema = SessionId.optional().describe(TAB_DESCRIPTION)

const ExecuteToolSchema = ExecuteInputSchema.extend({tab: TabSchema})

const DiscoverToolSchema = z.object({toolNames: z.array(z.string()), tab: TabSchema})

const WaitJobsToolSchema = WaitJobsInputSchema.extend({tab: TabSchema})

const ListTabsToolSchema = z.object({tab: TabSchema})

export type McpVars = {mcp: CallDeps}

type InSession = (tab: string | undefined, run: (code: CodeSession) => Promise<CodeReply>) => Promise<CodeReply>

function readTab(tab: string | undefined): SessionId | undefined {
  return tab === undefined ? undefined : SessionId.parse(tab)
}

function sandboxTools(catalog: ToolCatalog, staleness: EngineStaleness, inSession: InSession) {
  if (catalog.inventory === null) return []
  return [
    defineTool({
      name: EXECUTE_TOOL_NAME,
      description: executeDescription(catalog.inventory, staleness),
      inputSchema: ExecuteToolSchema,
    }).server((args) => inSession(args.tab, (code) => code.execute(args.typescriptCode))),
    defineTool({name: DISCOVER_TOOL_NAME, description: DISCOVER_DESCRIPTION, inputSchema: DiscoverToolSchema}).server(
      (args) => inSession(args.tab, (code) => code.discover(args.toolNames)),
    ),
    defineTool({name: WAIT_JOBS_TOOL_NAME, description: WAIT_JOBS_DESCRIPTION, inputSchema: WaitJobsToolSchema}).server(
      (args) => inSession(args.tab, (code) => code.wait(args.jobs)),
    ),
  ]
}

function listTabsTool(deps: CallDeps, request: CallRequest) {
  return defineTool({
    name: LIST_TABS_TOOL_NAME,
    description: LIST_TABS_DESCRIPTION,
    inputSchema: ListTabsToolSchema,
  }).server(async (args) => {
    const refusal = await callerRefusal(deps, request)
    if (refusal !== null) return failedReply(new Error(refusal))
    const tabs = await deps.tabRows(readTab(args.tab))
    return {content: [{type: 'text', text: safeStringify({tabs})}], structuredContent: {tabs}}
  })
}

function engineTools(deps: CallDeps, catalog: ToolCatalog, staleness: EngineStaleness, request: CallRequest) {
  const inSession: InSession = (tab, run) =>
    callSession(deps, readTab(tab), request)
      .then((session) => runInSession(deps, session, request, run))
      .catch((error: unknown) => {
        deps.runtime.runFork(Effect.logWarning('[mcp] a tool call failed outside its tool', {error}))
        return failedReply(error)
      })
  const directTools = catalog.direct.map((capability) =>
    defineTool({
      name: capability.name,
      description: capability.description,
      inputSchema: capability.inputSchema,
    }).server((args) => inSession(undefined, (code) => code.direct(capability.name, args))),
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
