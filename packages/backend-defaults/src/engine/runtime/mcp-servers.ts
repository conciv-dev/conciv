import {Effect} from 'effect'
import {Mcp} from '@conciv/backend-app-api'
import type {HarnessMcpServer} from '@conciv/types/harness-types'

export type DeclaredMcpServer = {readonly plugin: string; readonly server: HarnessMcpServer}

function carried(declared: Mcp.Declared): DeclaredMcpServer | null {
  const {name, plugin, config} = declared
  if (config.type === 'remote') {
    return {
      plugin,
      server: {name, type: 'remote', url: config.url, ...(config.headers ? {headers: config.headers} : {})},
    }
  }
  if (config.command.length === 0) return null
  return {
    plugin,
    server: {
      name,
      type: 'local',
      command: config.command,
      ...(config.environment ? {environment: config.environment} : {}),
    },
  }
}

export const harnessMcpServers = Effect.fn('core.mcp.harnessServers')(function* () {
  const declared = yield* Mcp.Service.use((mcp) => mcp.enabled())
  return declared.flatMap((server) => {
    const passed = carried(server)
    return passed ? [passed] : []
  })
})
