import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {CONCIV_SESSION_HEADER} from '@conciv/types/chat-types'
import type {TtyCommandFile} from '@conciv/types/terminal-types'
import type {HarnessConnectContext, HarnessMcpServer} from '@conciv/types/harness-types'

export const CLAUDE_BIN = 'claude'

type McpHttpServer = {type: 'http'; url: string; headers?: Record<string, string>}
type McpStdioServer = {type: 'stdio'; command: string; args?: string[]; env?: Record<string, string>}
type McpServer = McpHttpServer | McpStdioServer

export type McpServers = Record<string, McpServer>

const CONCIV_SERVER = 'conciv'

const CONFIG_MODE = 0o600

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

export function declaredMcpServers(declared: readonly HarnessMcpServer[]): McpServers {
  const servers: McpServers = {}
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
): {conciv: McpHttpServer} & McpServers {
  const conciv: McpHttpServer = {type: 'http', url: mcpUrl}
  return {
    ...declaredMcpServers(declared),
    conciv: sessionId ? {...conciv, headers: {[CONCIV_SESSION_HEADER]: sessionId}} : conciv,
  }
}

export function mcpConfigFile(directory: string, servers: McpServers): TtyCommandFile {
  return {
    path: join(directory, `conciv-mcp-${randomUUID()}.json`),
    contents: JSON.stringify({mcpServers: servers}),
    mode: CONFIG_MODE,
  }
}

export function claudeMcpArgs(path: string): string[] {
  return ['--mcp-config', path, '--strict-mcp-config']
}

export function claudeSessionArgs(harnessSessionId: string, resume: boolean): string[] {
  return [resume ? '--resume' : '--session-id', harnessSessionId]
}

export function claudeConnectCommand(ctx: HarnessConnectContext): {args: string[]; files: TtyCommandFile[]} {
  const session = ctx.harnessSessionId ? claudeSessionArgs(ctx.harnessSessionId, ctx.resume) : []
  const model = ctx.model ? ['--model', ctx.model] : []
  if (!ctx.mcpUrl) return {args: [...session, ...model], files: []}
  const file = mcpConfigFile(tmpdir(), mcpServerConfig(ctx.mcpUrl, ctx.concivSessionId, ctx.mcpServers ?? []))
  return {args: [...session, ...model, ...claudeMcpArgs(file.path)], files: [file]}
}
