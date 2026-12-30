import type {Effect, Scope} from 'effect'
import {BUNDLE_HEADER, FIGMA_MCP_SERVER, FIGMA_PLUGIN_BUNDLE} from './mcp-server.js'
import type {Context as PluginContext, Registration} from '@conciv/backend-plugin-api/effect/plugin'

export const FIGMA_AGENT_MCP_NAME = 'plugin:figma:figma'

export const declareFigmaAgentMcp = (
  ctx: Pick<PluginContext, 'mcp'>,
): Effect.Effect<Registration, never, Scope.Scope> =>
  ctx.mcp.transform((editor) => {
    if (editor.get(FIGMA_AGENT_MCP_NAME)) return
    editor.set(FIGMA_AGENT_MCP_NAME, {
      type: 'remote',
      url: FIGMA_MCP_SERVER,
      headers: {[BUNDLE_HEADER]: FIGMA_PLUGIN_BUNDLE},
    })
  })
