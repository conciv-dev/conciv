import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {Context, Effect, type Redacted} from 'effect'
import {designErrors, type DesignError} from '../errors/errors.js'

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

export const findFigmaKey = (ctx: Integrated): Effect.Effect<Redacted.Redacted<string> | null, DesignError> =>
  Effect.gen(function* () {
    const refused = () => designErrors.KEY_REFUSED()
    const active = yield* ctx.integration.connection.active(FIGMA_INTEGRATION).pipe(Effect.mapError(refused))
    if (active === undefined) return null
    const value = yield* ctx.integration.connection.resolve(active).pipe(Effect.mapError(refused))
    if (value === undefined || value.type !== 'key') return null
    return value.key
  })
