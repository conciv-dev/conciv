import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import type * as Credential from '@conciv/protocol/schema/credential'
import {Context, Effect, type Redacted} from 'effect'
import {designErrors, type DesignError} from '../errors/errors.js'

const FIGMA_INTEGRATION = 'figma'

const FIGMA_MCP_INTEGRATION = 'figma-mcp'

type FigmaKey = {readonly read: Effect.Effect<Redacted.Redacted<string> | null, DesignError>}

export const FigmaKey = Context.Service<FigmaKey>('@conciv/plugin-design-experimental/figma/FigmaKey')

type Integrated = Pick<PluginContext, 'integration'>

export const declareFigmaKey = Effect.fn('design-experimental.declareFigmaKey')(function* (ctx: Integrated) {
  yield* ctx.integration.transform((editor) => {
    editor.update(FIGMA_INTEGRATION, (integration) => {
      integration.name = 'Figma'
    })
    editor.method.update({integrationId: FIGMA_INTEGRATION, method: {type: 'key', label: 'Figma API key'}})
    editor.method.update({integrationId: FIGMA_INTEGRATION, method: {type: 'env', names: ['FIGMA_API_KEY']}})
  })
})

export const declareFigmaMcpKey = Effect.fn('design-experimental.declareFigmaMcpKey')(function* (ctx: Integrated) {
  yield* ctx.integration.transform((editor) => {
    editor.update(FIGMA_MCP_INTEGRATION, (integration) => {
      integration.name = 'Figma MCP'
    })
    editor.method.update({
      integrationId: FIGMA_MCP_INTEGRATION,
      method: {type: 'key', label: 'Figma MCP access token'},
    })
    editor.method.update({
      integrationId: FIGMA_MCP_INTEGRATION,
      method: {type: 'env', names: ['FIGMA_MCP_TOKEN']},
    })
  })
})

const activeCredential = (
  ctx: Integrated,
  integrationId: string,
): Effect.Effect<Credential.Value | null, DesignError> =>
  Effect.gen(function* () {
    const refused = () => designErrors.KEY_REFUSED()
    const active = yield* ctx.integration.connection.active(integrationId).pipe(Effect.mapError(refused))
    if (active === undefined) return null
    const value = yield* ctx.integration.connection.resolve(active).pipe(Effect.mapError(refused))
    return value ?? null
  })

export const findFigmaKey = (ctx: Integrated): Effect.Effect<Redacted.Redacted<string> | null, DesignError> =>
  Effect.map(activeCredential(ctx, FIGMA_INTEGRATION), (value) =>
    value !== null && value.type === 'key' ? value.key : null,
  )

export const findFigmaMcpKey = (ctx: Integrated): Effect.Effect<Redacted.Redacted<string> | null, DesignError> =>
  Effect.map(activeCredential(ctx, FIGMA_MCP_INTEGRATION), (value) => {
    if (value === null) return null
    if (value.type === 'oauth') return value.access
    return value.type === 'key' ? value.key : null
  })
