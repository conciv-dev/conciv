import {Context, Effect, type Redacted} from 'effect'
import {type DesignError, designErrors} from '../errors/errors.js'
import type * as Credential from '@conciv/protocol/schema/credential'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'

const FIGMA_INTEGRATION = 'figma'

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
