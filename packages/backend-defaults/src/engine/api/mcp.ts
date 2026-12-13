import {Effect} from 'effect'
import {aiErrors, declaredText} from '@conciv/errors'
import {Hono} from 'hono'
import {z} from 'zod'
import {defineTool} from '@conciv/types/chat-tool-types'
import {failureText, safeStringify, type CodeReply} from '@conciv/protocol'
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
import {type CodeCapability, type ToolCatalog, type UnavailableTool} from '../../index.js'
import {createMCPServer, nestedInput} from '../../ai.js'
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
import {
  DISCOVER_TOOLS_DESCRIPTION,
  executeDescription,
  LIST_TABS_DESCRIPTION,
  TAB_DESCRIPTION,
} from './mcp-descriptions.js'
import {WaitJobsInputSchema, WAIT_JOBS_DESCRIPTION, WAIT_JOBS_TOOL_NAME} from '../../code-mode-job.js'
import {EXECUTE_TOOL_NAME, ExecuteInputSchema} from '@conciv/protocol/execute-schemas'
import {Log} from '@internal/log'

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

function sandboxTools(catalog: ToolCatalog, inSession: InSession) {
  if (catalog.inventory === null) return []
  return [
    defineTool({
      name: EXECUTE_TOOL_NAME,
      description: executeDescription(catalog.inventory),
      inputSchema: ExecuteToolSchema,
    }).server((args) => inSession(args.tab, 'act', (code) => code.execute(args.typescriptCode))),
    defineTool({
      name: DISCOVER_TOOL_NAME,
      description: DISCOVER_TOOLS_DESCRIPTION,
      inputSchema: DiscoverToolSchema,
    }).server((args) => inSession(args.tab, 'act', (code) => code.discover(args.toolNames))),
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
    const rows = await deps.tabRows(args.tab)
    const linked = request.trace.hub !== null && request.engineCaller
    if (linked && args.tab === undefined && rows.length === 0) {
      const url = deps.pageUrl()
      const signIn = (url === undefined ? null : deps.signInLink(url)) ?? {command: 'conciv auth link <page URL>'}
      return {
        content: [{type: 'text', text: safeStringify({tabs: rows, signIn})}],
        structuredContent: {tabs: rows, signIn},
      }
    }
    const tabs = linked
      ? rows.map((row) =>
          row.state === 'unauthorized'
            ? {
                ...row,
                authorize: aiErrors.TAB_NOT_AUTHORIZED({
                  tab: row.tab,
                  href: row.href,
                  signInLink: deps.signInLink(row.href)?.link,
                }).message,
              }
            : row,
        )
      : rows
    return {content: [{type: 'text', text: safeStringify({tabs})}], structuredContent: {tabs}}
  })
}

async function engineTools(deps: CallDeps, catalog: ToolCatalog, request: CallRequest) {
  const inSession: InSession = (tab, kind, run) =>
    admit(deps, request, tab, kind)
      .then(async (admitted) =>
        typeof admitted === 'string' ? refusedReply(admitted) : run(await openCodeSession(deps, admitted, request)),
      )
      .catch((error: unknown) => {
        deps.runtime.logInUnit('mcp.request', Log.warn('[mcp] a tool call failed outside its tool', {cause: error}))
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
      catch: (cause): UnavailableTool => ({
        name: capability.name,
        error: aiErrors.TOOL_SCHEMA_UNREADABLE({tool: capability.name, reason: failureText(cause)}),
      }),
    })
  const [directTools, leftOut] = await deps.runtime.runUnit('mcp.request', Effect.partition(catalog.direct, directTool))
  const unavailable = [...catalog.unavailable, ...leftOut]
  unavailable.forEach(deps.unavailable)
  return {
    tools: [...sandboxTools(catalog, inSession), ...directTools, listTabsTool(deps, request)],
    unavailable,
  }
}

const UnavailableCallSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]),
  method: z.literal('tools/call'),
  params: z.object({name: z.string()}),
})

async function unavailableCall(raw: Request, unavailable: readonly UnavailableTool[]) {
  if (unavailable.length === 0) return null
  const call = UnavailableCallSchema.safeParse(
    await raw
      .clone()
      .json()
      .catch(() => null),
  )
  if (!call.success) return null
  const tool = unavailable.find((each) => each.name === call.data.params.name)
  if (tool === undefined) return null
  return {
    jsonrpc: '2.0' as const,
    id: call.data.id,
    result: {content: [{type: 'text' as const, text: declaredText(tool.error)}], isError: true},
  }
}

const app = new Hono<{Variables: McpVars}>().post('/', (c) =>
  c.var.mcp.requestUnit('mcp.request', c.req.raw, () => handleMcp(c.var.mcp, c.req.raw)),
)

async function handleMcp(deps: McpVars['mcp'], raw: Request): Promise<Response> {
  if (loopbackHostAllowlist(raw.headers.get('host')).length === 0) return new Response('forbidden host', {status: 403})
  const request: CallRequest = {
    header: sessionIdFromHeaders(raw.headers),
    nativeId: nativeIdFromHeaders(raw.headers),
    trace: callTrace((name) => raw.headers.get(name), deps.ids),
    signal: raw.signal,
    engineCaller: deps.engineCaller(raw.url),
  }
  const catalog = await deps.catalog()
  const {tools, unavailable} = await engineTools(deps, catalog, request)
  const refused = await unavailableCall(raw, unavailable)
  if (refused !== null) return Response.json(refused)
  const server = createMCPServer({
    name: 'conciv',
    version: corePackage.version,
    tools,
    onerror: (error) => deps.runtime.logInUnit('mcp.request', Log.error('[mcp] the MCP server failed', {cause: error})),
  })
  return server.handle(raw)
}

export default app
