import type {Route} from '@conciv/protocol/schema/rpc'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import type {ClientOptions} from '@orpc/client'
import {oc} from '@orpc/contract'
import {openapi} from '@orpc/openapi'
import {OpenAPILink} from '@orpc/openapi/fetch'
import {z} from 'zod'
import type {RpcClientContext} from './engine-connection.js'

export function engineTarget(address: string, token: string | undefined) {
  const target = new URL(address)
  if (token !== undefined && token !== '') target.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  return {origin: target.origin, url: `/${target.pathname.slice(1)}${target.search}` as const}
}

const Invocation = z.object({input: z.unknown().optional()})

export function callRoute(
  route: Route,
  {
    target,
    input,
    options,
  }: {target: ReturnType<typeof engineTarget>; input: unknown; options: ClientOptions<RpcClientContext>},
) {
  const link = new OpenAPILink<RpcClientContext>(oc.meta(openapi(route)), target)
  return link.call([], Invocation.parse(input).input, options)
}
