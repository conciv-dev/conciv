import type {Rpc} from '@conciv/backend-app-api'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {
  makeEngineLevelGate,
  requestLogger,
  rpcEventsPlugin,
  type EvlogLoggerContext,
  type LogSettings,
} from '@internal/log/server'
import {handlerGen} from '@orpc/effect'
import {openapi} from '@orpc/openapi'
import {OpenAPIHandler} from '@orpc/openapi/fetch'
import {os} from '@orpc/server'
import {ResponseHeadersHandlerPlugin, type ResponseHeadersHandlerPluginContext} from '@orpc/server/plugins'
import {Effect} from 'effect'
import type {Handler} from 'hono'
import {z} from 'zod'
import type {PluginRuntime} from '../../runtime/plugin-runtime.js'
import {makeCallContext} from './mount.js'

type RouteContext = EvlogLoggerContext & ResponseHeadersHandlerPluginContext

const RouteInput = z.looseObject({}).transform((input) => {
  delete input[CONCIV_AUTH_TOKEN_QUERY_PARAM]
  return input
})

export function makePluginRoutes(plugins: () => PluginRuntime, events: LogSettings.RpcEvents) {
  const builder = os
    .$context<RouteContext>()
    .use(async ({context, next}) => next({context: await makeCallContext(plugins().runtime)(requestLogger(context))}))
    .use(makeEngineLevelGate())
    .errors({NOT_FOUND: {}, BAD_REQUEST: {}, INTERNAL_SERVER_ERROR: {}})
    .input(RouteInput)
    .use(async ({context, next}) => {
      const result = await next()
      if (result.output instanceof File) {
        context.resHeaders?.set('cache-control', 'private')
        context.resHeaders?.set('content-security-policy', 'sandbox')
      }
      return result
    })

  function procedure({prefix, method, path, call}: Rpc.BoundRoute) {
    return builder.meta(openapi({method, path: `${prefix}${path}`})).handler(
      handlerGen(function* ({input, errors}) {
        return yield* call(input).pipe(
          Effect.mapError((error) => {
            if (error.type === 'NOT_FOUND') return errors.NOT_FOUND()
            if (error.type === 'rpc.invalid_input') return errors.BAD_REQUEST()
            return errors.INTERNAL_SERVER_ERROR()
          }),
        )
      }),
    )
  }

  let handler: OpenAPIHandler<RouteContext> | undefined
  const update = (routes: readonly Rpc.BoundRoute[]) => {
    handler = routes.length
      ? new OpenAPIHandler<RouteContext>(
          Object.fromEntries(routes.map((route) => [route.prefix + route.path, procedure(route)])),
          {plugins: [rpcEventsPlugin(events), new ResponseHeadersHandlerPlugin()]},
        )
      : undefined
  }
  const serve: Handler = async (c) => {
    await plugins().awaitActivation()
    const result = await handler?.handle(c.req.raw, {context: {}})
    return result?.response ? c.newResponse(result.response.body, result.response) : c.notFound()
  }
  return {update, serve}
}
