import type {Rpc} from '@conciv/backend-app-api'
import {engineErrors} from '@conciv/errors'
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
import {OpenAPILinkCodec} from '@orpc/openapi/standard'
import {ORPCError, os} from '@orpc/server'
import {sign, unsign} from '@orpc/server/helpers'
import {Effect} from 'effect'
import type {Handler} from 'hono'
import {z} from 'zod'
import {makeCallContext, type PluginHost} from './mount.js'

const Grant = z.tuple([z.string().regex(/^[\w-]+\.[\w-]+$/)])
const Payload = z.object({address: z.string(), expires: z.int()})
const Owner = z
  .string()
  .min(1)
  .refine((id) => id !== '.' && id !== '..')
const MINUTE = 60_000

function payload(address: string, expires: number) {
  return Buffer.from(JSON.stringify({address, expires})).toString('base64url')
}

export function makePluginRoutes(host: () => PluginHost, events: LogSettings.RpcEvents) {
  const secret = crypto.randomUUID()
  const builder = os
    .$context<EvlogLoggerContext>()
    .use(async ({context, next}) => next({context: await makeCallContext(host())(requestLogger(context))}))
    .use(makeEngineLevelGate())

  function procedure(call: Parameters<Rpc.MountRoutes>[1]['call'], name: string) {
    return builder.handler(
      handlerGen(function* ({input}) {
        return yield* call(name, input).pipe(
          Effect.mapError((error) => {
            if (error.type === 'NOT_FOUND') return new ORPCError('NOT_FOUND')
            if (error.type === 'rpc.invalid_input') return new ORPCError('BAD_REQUEST')
            return new ORPCError('INTERNAL_SERVER_ERROR')
          }),
        )
      }),
    )
  }

  const registrations = new Map<string, {prefix: string; methods: Record<string, ReturnType<typeof procedure>>}>()
  const handlers = new Map<string, OpenAPIHandler<EvlogLoggerContext>>()

  function rebuild(prefix: string) {
    const router = Object.fromEntries(
      Array.from(registrations)
        .filter(([, entry]) => entry.prefix === prefix)
        .map(([id, entry]) => [id, entry.methods]),
    )
    if (Object.keys(router).length === 0) {
      handlers.delete(prefix)
      return
    }
    handlers.set(
      prefix,
      new OpenAPIHandler<EvlogLoggerContext>(router, {
        plugins: [rpcEventsPlugin(events)],
      }),
    )
  }

  const mount: Rpc.MountRoutes = (pluginId, {rpcId, routes, call}) => {
    const prefix = `/plugins/${encodeURIComponent(Owner.parse(pluginId))}`
    if (registrations.has(rpcId)) throw engineErrors.BAD_REQUEST({message: `Duplicate routed RPC: ${rpcId}`})
    const methods = Object.fromEntries(
      routes.map(([name, {method, path}]) => [name, procedure(call, name).meta(openapi({method, path}))]),
    )
    const entry = {prefix, methods}
    registrations.set(rpcId, entry)
    rebuild(prefix)
    return () => {
      if (registrations.get(rpcId) !== entry) return
      registrations.delete(rpcId)
      rebuild(prefix)
    }
  }

  const grant = Effect.fn('Plugin.grant')(function* ({
    rpcId,
    method,
    input,
  }: {
    rpcId: string
    method: string
    input?: unknown
  }) {
    const entry = registrations.get(rpcId)
    if (!entry || !Object.hasOwn(entry.methods, method))
      return yield* Effect.fail(engineErrors.NOT_FOUND({message: 'Unknown plugin route'}))
    const codec = new OpenAPILinkCodec(entry.methods)
    const {url} = yield* Effect.tryPromise({
      try: () => codec.encodeInput(input, [method], {context: {}}),
      catch: () => engineErrors.BAD_REQUEST({message: 'Invalid plugin route parameters'}),
    })
    const expires = (Math.floor(Date.now() / MINUTE) + 2) * MINUTE
    const signed = yield* Effect.promise(() => sign(payload(entry.prefix + url, expires), secret))
    return {prefix: entry.prefix, grant: signed}
  })

  async function verify(url: URL) {
    const query = Grant.safeParse(url.searchParams.getAll('grant'))
    if (!query.success) return
    const verified = await unsign(query.data[0], secret)
    if (!verified) return
    const {address, expires} = Payload.parse(JSON.parse(Buffer.from(verified, 'base64url').toString()))
    url.searchParams.delete('grant')
    if (expires > Date.now() && address === url.pathname + url.search) return expires
  }

  const serve: Handler = async (c) => {
    const url = new URL(c.req.url)
    const owner = Owner.safeParse(url.pathname.split('/')[2])
    if (!owner.success || c.req.method !== 'GET') return c.notFound()
    const prefix = `/plugins/${owner.data}` as const
    const handler = handlers.get(prefix)
    const expires = await verify(url)
    if (!handler || expires === undefined) return c.notFound()
    const request = new Request(url, {signal: c.req.raw.signal, headers: c.req.raw.headers})
    const {response} = await handler.handle(request, {prefix, context: {}})
    if (!response || response.status === 404) return c.notFound()
    if (response.ok && response.headers.has('content-disposition')) {
      const seconds = Math.max(0, Math.floor((expires - Date.now()) / 1000))
      response.headers.set('cache-control', `private, max-age=${seconds}`)
      response.headers.set('content-security-policy', 'sandbox')
    }
    return c.newResponse(response.body, response)
  }
  return {mount, grant, serve}
}
