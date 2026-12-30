import {oc} from '@orpc/contract'
import {openapi} from '@orpc/openapi'
import {StandardLink} from '@orpc/client/standard'
import {FetchLinkTransport} from '@orpc/client/fetch'
import {OpenAPILinkCodec} from '@orpc/openapi/standard'
import {type Route, routePath} from '@conciv/protocol/schema/rpc'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'

export type RouteFetch = (path: string, init: RequestInit) => Promise<Response>

export function engineTarget(base: string, path: string, token: string | undefined) {
  const target = new URL(`${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`)
  if (token !== undefined && token !== '') target.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  return target
}

export function makeRoute(rpcId: string, route: Route, server: () => string, fetch: RouteFetch) {
  const path = routePath(rpcId, route.path)
  const codec = new OpenAPILinkCodec(oc.meta(openapi({method: route.method, path})))
  const link = new StandardLink(codec, new FetchLinkTransport({fetch}))

  return {
    async url(input: unknown) {
      const request = await codec.encodeInput(input, [], {context: {}})
      return server().replace(/\/$/, '') + request.url
    },
    get: (input: unknown, options?: {signal?: AbortSignal}) =>
      link.call([], input, {context: {}, signal: options?.signal}),
  }
}
