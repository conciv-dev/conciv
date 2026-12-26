import {routePath, type Route} from '@conciv/protocol/schema/rpc'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM} from '@conciv/types/rpc-types'
import {oc} from '@orpc/contract'
import {getDynamicPathParams, openapi, OpenAPISerializer} from '@orpc/openapi'
import {OpenAPILink} from '@orpc/openapi/fetch'
import {z} from 'zod'

export type RouteFetch = (path: string, init: RequestInit) => Promise<Response>

export function engineTarget(base: string, path: string, token: string | undefined) {
  const target = new URL(`${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`)
  if (token !== undefined && token !== '') target.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, token)
  return target
}

const Fields = z.looseObject({})

export function makeRoute(rpcId: string, route: Route, server: () => string, fetch: RouteFetch) {
  const path = routePath(rpcId, route.path)
  const params = getDynamicPathParams(path) ?? []
  const serializer = new OpenAPISerializer()
  const link = new OpenAPILink(oc.meta(openapi({method: route.method, path})), {fetch, serializer})

  function url(input: unknown) {
    const fields = Fields.parse(input ?? {})
    const query = {...fields}
    let pathname: string = path
    for (const {segment, parameterName} of params) {
      const value = serializer.serializeJson(fields[parameterName]).json
      const part = String(value ?? '')
      if (!part || part === '.' || part === '..') throw new TypeError(`Invalid path parameter: ${parameterName}`)
      pathname = pathname.replace(segment, encodeURIComponent(part.toWellFormed()))
      delete query[parameterName]
    }
    const search = new URLSearchParams()
    const form = serializer.serialize(query, {asFormData: true})
    if (form instanceof FormData) form.forEach((value, key) => search.append(key, String(value)))
    return server().replace(/\/$/, '') + pathname + (search.size ? `?${search}` : '')
  }

  return {
    url,
    get: (input: unknown, options?: {signal?: AbortSignal}) =>
      link.call([], input, {context: {}, signal: options?.signal}),
  }
}
