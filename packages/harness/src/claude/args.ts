import {CONCIV_SESSION_HEADER} from '@conciv/types/chat-types'
import type {HarnessConnectContext, HarnessMcpServer} from '@conciv/types/harness-types'

export const CLAUDE_BIN = 'claude'

type McpHttpServer = {type: 'http'; url: string; headers?: Record<string, string>}
type McpStdioServer = {type: 'stdio'; command: string; args?: string[]; env?: Record<string, string>}
type McpServer = McpHttpServer | McpStdioServer

const CONCIV_SERVER = 'conciv'

function passedThrough(server: HarnessMcpServer): McpServer | null {
  if (server.type === 'remote') {
    return {type: 'http', url: server.url, ...(server.headers ? {headers: {...server.headers}} : {})}
  }
  const [command, ...args] = server.command
  if (command === undefined) return null
  return {
    type: 'stdio',
    command,
    ...(args.length > 0 ? {args} : {}),
    ...(server.environment ? {env: {...server.environment}} : {}),
  }
}

export function declaredMcpServers(declared: readonly HarnessMcpServer[]): Record<string, McpServer> {
  const servers: Record<string, McpServer> = {}
  for (const server of declared) {
    if (server.name === CONCIV_SERVER) continue
    const passed = passedThrough(server)
    if (passed) servers[server.name] = passed
  }
  return servers
}

export function mcpServerConfig(
  mcpUrl: string,
  sessionId?: string,
  declared: readonly HarnessMcpServer[] = [],
): {conciv: McpHttpServer} & Record<string, McpServer> {
  const conciv: McpHttpServer = {type: 'http', url: mcpUrl}
  return {
    ...declaredMcpServers(declared),
    conciv: sessionId ? {...conciv, headers: {[CONCIV_SESSION_HEADER]: sessionId}} : conciv,
  }
}

export function claudeMcpArgs(
  mcpUrl: string,
  sessionId?: string,
  declared: readonly HarnessMcpServer[] = [],
): string[] {
  return [
    '--mcp-config',
    JSON.stringify({mcpServers: mcpServerConfig(mcpUrl, sessionId, declared)}),
    '--strict-mcp-config',
  ]
}

export function claudeSessionArgs(harnessSessionId: string, resume: boolean): string[] {
  return [resume ? '--resume' : '--session-id', harnessSessionId]
}

export function claudeConnectArgs(ctx: HarnessConnectContext): string[] {
  const session = ctx.harnessSessionId ? claudeSessionArgs(ctx.harnessSessionId, ctx.resume) : []
  const model = ctx.model ? ['--model', ctx.model] : []
  const mcp = ctx.mcpUrl ? claudeMcpArgs(ctx.mcpUrl, ctx.concivSessionId, ctx.mcpServers ?? []) : []
  return [...session, ...model, ...mcp]
}
