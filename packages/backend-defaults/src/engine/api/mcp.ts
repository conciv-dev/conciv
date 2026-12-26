import {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {aiErrors, declaredText, catalogError, causeFrom, engineRuntimeErrors} from '@conciv/errors'
import {Hono} from 'hono'
import {z} from 'zod'
import {defineTool} from '@conciv/types/chat-tool-types'
import {failureText, safeStringify, type CodeReply} from '@conciv/protocol'
import {HTTPException} from 'hono/http-exception'
import {
  BrowserTabId,
  CONCIV_HARNESS_SESSION_HEADER,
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
  resolveCaller,
  type CallDeps,
  type CallKind,
  type CallRequest,
  type CodeSession,
} from './call-session.js'
import {
  DISCOVER_TOOLS_DESCRIPTION,
  executeDescription,
  LIST_TABS_DESCRIPTION,
  SESSION_DESCRIPTION,
  TAB_DESCRIPTION,
} from './mcp-descriptions.js'
import {WaitJobsInputSchema, WAIT_JOBS_DESCRIPTION, WAIT_JOBS_TOOL_NAME} from '../../code-mode-job.js'
import {EXECUTE_TOOL_NAME, ExecuteInputSchema} from '@conciv/protocol/execute-schemas'
import {Log} from '@internal/log'

function sessionIdFromHeaders(headers: Headers): SessionId | null {
  const raw = headers.get(CONCIV_SESSION_HEADER)?.trim()
  if (!raw) return null
  if (!isSessionId(raw)) throw new HTTPException(400, {message: 'invalid session id (must be ours)'})
  return raw
}

function nativeIdFromHeaders(headers: Headers): HarnessSessionId | null {
  const raw = headers.get(CONCIV_HARNESS_SESSION_HEADER)?.trim()
  if (!raw) return null
  if (!isHarnessSessionId(raw)) throw new HTTPException(400, {message: 'invalid harness session id'})
  return raw
}

const DISCOVER_TOOL_NAME = 'discover_tools'

const LIST_TABS_TOOL_NAME = 'list_tabs'

const target = {
  tab: BrowserTabId.brand<'ConcivBrowserTabId', 'inout'>().optional().describe(TAB_DESCRIPTION),
  session: SessionId.brand<'ConcivSessionId', 'inout'>().optional().describe(SESSION_DESCRIPTION),
}

const ExecuteToolSchema = ExecuteInputSchema.extend(target)

const DiscoverToolSchema = z.object({toolNames: z.array(z.string()), ...target})

const WaitJobsToolSchema = WaitJobsInputSchema.extend(target)

const ListTabsToolSchema = z.object(target)

const DirectArgsSchema = z.object({...target, input: z.unknown()})

export type McpVars = {mcp: CallDeps}

type InSession = (
  target: {tab?: BrowserTabId; session?: SessionId},
  kind: CallKind,
  run: (code: CodeSession) => Effect.Effect<CodeReply, EvlogError>,
) => Promise<CodeReply>

function sandboxTools(catalog: ToolCatalog, inSession: InSession) {
  if (catalog.inventory === null) return []
  return [
    defineTool({
      name: EXECUTE_TOOL_NAME,
      description: executeDescription(catalog.inventory),
      inputSchema: ExecuteToolSchema,
    }).server((args) => inSession(args, 'act', (code) => code.execute(args.typescriptCode))),
    defineTool({
      name: DISCOVER_TOOL_NAME,
      description: DISCOVER_TOOLS_DESCRIPTION,
      inputSchema: DiscoverToolSchema,
    }).server((args) => inSession(args, 'act', (code) => code.discover(args.toolNames))),
    defineTool({name: WAIT_JOBS_TOOL_NAME, description: WAIT_JOBS_DESCRIPTION, inputSchema: WaitJobsToolSchema}).server(
      (args) => inSession(args, 'read', (code) => code.wait(args.jobs)),
    ),
  ]
}

function listTabsTool(deps: CallDeps, request: CallRequest) {
  return defineTool({
    name: LIST_TABS_TOOL_NAME,
    description: LIST_TABS_DESCRIPTION,
    inputSchema: ListTabsToolSchema,
  }).server((args) =>
    deps.runtime.runInCurrentUnit(
      Effect.gen(function* () {
        const refusal = yield* admitCaller(deps, request)
        if (refusal !== null) return refusedReply(refusal)
        const {tabs, server} = yield* deps.tabRows(args)
        return {content: [{type: 'text', text: safeStringify({tabs, server})}], structuredContent: {tabs, server}}
      }),
      {signal: request.signal},
    ),
  )
}

const engineTools = Effect.fn('core.mcp.tools')(function* (
  deps: CallDeps,
  call: {catalog: ToolCatalog; request: CallRequest},
) {
  const {catalog, request} = call
  const inSession: InSession = (named, kind, run) =>
    deps.runtime
      .runInCurrentUnit(
        Effect.gen(function* () {
          const admitted = yield* admit(deps, {request, target: named, kind})
          if (typeof admitted === 'string') return refusedReply(admitted)
          return yield* run(yield* openCodeSession(deps, {admitted, request}))
        }),
        {signal: request.signal},
      )

      .catch((error: unknown) => {
        deps.runtime.logInUnit('mcp.request', Log.error('[mcp] a tool call failed outside its tool', {cause: error}))
        return failedReply(error)
      })
  const directTool = (capability: CodeCapability) =>
    Effect.try({
      try: () =>
        defineTool({
          name: capability.name,
          description: capability.description,
          inputSchema: nestedInput(capability.inputSchema, {
            tab: {type: 'string', description: TAB_DESCRIPTION},
            session: {type: 'string', description: SESSION_DESCRIPTION},
          }),
        }).server((args) => {
          const parsed = DirectArgsSchema.safeParse(args)
          if (!parsed.success) return failedReply(parsed.error)
          return inSession(parsed.data, 'act', (code) => code.direct(capability.name, parsed.data.input))
        }),
      catch: (cause): UnavailableTool => ({
        name: capability.name,
        error: aiErrors.TOOL_SCHEMA_UNREADABLE({tool: capability.name, reason: failureText(cause)}),
      }),
    })
  const [directTools, leftOut] = yield* Effect.partition(catalog.direct, directTool)
  const unavailable = [...catalog.unavailable, ...leftOut]
  unavailable.forEach(deps.unavailable)
  return {
    tools: [...sandboxTools(catalog, inSession), ...directTools, listTabsTool(deps, request)],
    unavailable,
  }
})

const UnavailableCallSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]),
  method: z.literal('tools/call'),
  params: z.object({name: z.string()}),
})

export const readMcpBody = (raw: Request) =>
  Effect.tryPromise({
    try: async (): Promise<unknown> => raw.clone().json(),
    catch: (cause) => catalogError(cause) ?? engineRuntimeErrors.MCP_REQUEST_FAILED(causeFrom(cause)),
  })

const unavailableCall = Effect.fn('core.mcp.unavailableCall')(function* (
  raw: Request,
  unavailable: readonly UnavailableTool[],
) {
  if (!unavailable.length) return null
  const call = UnavailableCallSchema.safeParse(yield* readMcpBody(raw))
  if (!call.success) return null
  const tool = unavailable.find((each) => each.name === call.data.params.name)
  if (tool === undefined) return null
  return {
    jsonrpc: '2.0' as const,
    id: call.data.id,
    result: {content: [{type: 'text' as const, text: declaredText(tool.error)}], isError: true},
  }
})

const app = new Hono<{Variables: McpVars}>().post('/', (c) =>
  c.var.mcp.requestUnit('mcp.request', c.req.raw, () =>
    c.var.mcp.runtime.runInCurrentUnit(handleMcp(c.var.mcp, c.req.raw), {signal: c.req.raw.signal}),
  ),
)

const handleMcp = Effect.fn('core.mcp.request')(function* (deps: McpVars['mcp'], raw: Request) {
  if (loopbackHostAllowlist(raw.headers.get('host')).length === 0) return new Response('forbidden host', {status: 403})
  const header = (name: string): string | null => raw.headers.get(name)
  const trace = callTrace(header, deps.ids)
  const clientSession = nativeIdFromHeaders(raw.headers)
  const request: CallRequest = {
    caller: yield* resolveCaller(deps, {
      session: sessionIdFromHeaders(raw.headers),
      nativeId: clientSession,
      hub: trace.hub,
    }),
    clientSession,
    trace,
    signal: raw.signal,
  }
  const catalog = yield* deps.catalog
  const {tools, unavailable} = yield* engineTools(deps, {catalog, request})
  const inspected = yield* Effect.result(unavailableCall(raw, unavailable))
  if (inspected._tag === 'Failure') {
    if (!(inspected.failure.cause instanceof SyntaxError)) return yield* Effect.fail(inspected.failure)
    yield* Log.warn('Invalid JSON in the MCP request, delegating the parse error to the MCP server')
  } else if (inspected.success !== null) return Response.json(inspected.success)
  const server = createMCPServer({
    name: 'conciv',
    version: corePackage.version,
    tools,
    onerror: (error) => deps.runtime.logInUnit('mcp.request', Log.error('[mcp] the MCP server failed', {cause: error})),
  })
  return yield* Effect.tryPromise({
    try: async () => server.handle(raw),
    catch: (cause) => catalogError(cause) ?? engineRuntimeErrors.MCP_REQUEST_FAILED(causeFrom(cause)),
  })
})

export default app
