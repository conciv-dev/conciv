import {once} from 'node:events'
import {z} from 'zod'
import {Effect} from 'effect'
import {log} from 'evlog'
import {MCPConnectionError, type McpServerTool} from '@tanstack/ai-mcp'
import {createMCPServer} from '@tanstack/ai-mcp/server'
import {serveMCPStdio} from '@tanstack/ai-mcp/server/stdio'
import {concivHome} from '@conciv/home'
import {
  DISCOVER_TOOL_NAME,
  EXECUTE_TOOL_NAME,
  LIST_TABS_TOOL_NAME,
  WAIT_JOBS_TOOL_NAME,
} from '@conciv/protocol/execute-schemas'
import {SessionId} from '@conciv/types/chat-types'
import {defineTool} from '@conciv/types/chat-tool-types'
import type {InitHarnessId} from '@conciv/types/harness-types'
import cliManifest from '../package.json' with {type: 'json'}
import type {CliOutcome} from './envelope.js'
import {ENGINE_READ_MS, errorText, makeEngineReach, type ToolResult, type Usable} from './engine-read.js'
import {causeFrom, cliErrors} from '@conciv/errors'

const TabArgsSchema = z.object({tab: SessionId.optional()}).loose()

const FALLBACK_DESCRIPTIONS = {
  [EXECUTE_TOOL_NAME]:
    'Run TypeScript in the sandbox of a running conciv dev server. Every capability is an async external_* function; pass the tab from list_tabs as tab.',
  [DISCOVER_TOOL_NAME]: 'Typed signatures for the named external_* capabilities of execute_typescript.',
  [WAIT_JOBS_TOOL_NAME]: 'Wait for the result of a script that answered with a job id and a wait call.',
  [LIST_TABS_TOOL_NAME]: 'List the open conciv tabs of every running conciv dev server on this machine.',
}

type ToolName = keyof typeof FALLBACK_DESCRIPTIONS

const TAB_TOOLS: ToolName[] = [EXECUTE_TOOL_NAME, DISCOVER_TOOL_NAME, WAIT_JOBS_TOOL_NAME]

type Failed = {engine: Usable | null; error: unknown}

export async function runHub(env: NodeJS.ProcessEnv, agent: InitHarnessId): Promise<CliOutcome> {
  const reach = makeEngineReach(concivHome({env}), agent)

  async function target(tab: SessionId | undefined): Promise<Usable> {
    return tab === undefined ? reach.firstEngine() : (await reach.tabOwner(tab)).engine
  }

  function forward(name: ToolName, args: unknown, signal: AbortSignal | undefined): Promise<ToolResult> {
    const tab = TabArgsSchema.parse(args).tab
    const attempt = Effect.tryPromise({try: () => target(tab), catch: (error): Failed => ({engine: null, error})}).pipe(
      Effect.flatMap((engine) =>
        reach
          .use(engine, (client, aborted) => client.callTool(name, args, {signal: aborted}))
          .pipe(Effect.mapError((error): Failed => ({engine, error}))),
      ),
    )
    return Effect.runPromise(
      attempt.pipe(
        Effect.retry({
          times: 1,
          while: (failed) => failed.engine !== null && neverRan(failed.error),
        }),
        Effect.mapError((failed) =>
          failed.engine === null ? failed.error : callFailed(tab, failed.engine, failed.error),
        ),
      ),
      signal === undefined ? undefined : {signal},
    )
  }

  async function engineTools(): Promise<McpServerTool[]> {
    const engine = await reach.firstEngine()
    return Effect.runPromise(
      reach.use(engine, (client, signal) =>
        client.tools({signal: AbortSignal.any([signal, AbortSignal.timeout(ENGINE_READ_MS)])}),
      ),
    )
  }

  const listed = await engineTools().catch((error: unknown) => {
    logHub('reading the tools of a running conciv engine failed; using the built-in descriptions', error)
    return []
  })

  function description(name: ToolName): string {
    return listed.find((tool) => tool.name === name)?.description ?? FALLBACK_DESCRIPTIONS[name]
  }

  const tabTools = TAB_TOOLS.map((name) =>
    defineTool({
      name,
      description: description(name),
      inputSchema: listed.find((tool) => tool.name === name)?.inputSchema ?? TabArgsSchema,
    }).server(async (args, context) => forward(name, args, context?.abortSignal)),
  )
  const listTabs = defineTool({
    name: LIST_TABS_TOOL_NAME,
    description: description(LIST_TABS_TOOL_NAME),
    inputSchema: z.object({}),
  }).server(async () => ({content: await reach.listAllTabs()}))

  const server = createMCPServer({
    name: 'conciv-hub',
    version: cliManifest.version,
    sessions: 'memory',
    tools: [...tabTools, listTabs],
  })
  const served = serveMCPStdio(server)
  await once(process.stdin, 'end')
  await served.close()
  await reach.close()
  return {report: 'none', code: 0}
}

function neverRan(error: unknown): boolean {
  return error instanceof MCPConnectionError && (unauthorized(error.cause) || refused(error.cause))
}

function unauthorized(error: unknown): boolean {
  return error instanceof Error && 'status' in error && error.status === 401
}

function refused(error: unknown): boolean {
  return error instanceof Error && (('code' in error && error.code === 'ECONNREFUSED') || refused(error.cause))
}

function callFailed(tab: SessionId | undefined, engine: Usable, error: unknown) {
  const reason = errorText(error)
  if (tab === undefined) {
    return cliErrors.CALL_FAILED({
      root: engine.root,
      reason,
      after: 'the next call looks up a running conciv dev server again',
      ...causeFrom(error),
    })
  }
  return cliErrors.TAB_CALL_FAILED({tab, root: engine.root, reason, ...causeFrom(error)})
}

function logHub(message: string, error: unknown): void {
  log.error({action: 'conciv mcp', message, error: errorText(error)})
}
