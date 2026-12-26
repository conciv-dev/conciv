import {createORPCClient, ORPCError} from '@orpc/client'
import {RPCLink, type RPCLinkOptions} from '@orpc/client/fetch'
import {ValidationError, type RouterContractClient} from '@orpc/contract'
import {ResponseValidationLinkPlugin} from '@orpc/contract/plugins'
import {engineTarget, type RouteFetch} from './plugin-route.js'
import {CONCIV_VERSION_HEADER} from '@conciv/types/rpc-types'
import {contract, contractCode} from '@conciv/protocol'
import contractManifest from '../../../protocol/package.json' with {type: 'json'}
import {
  callHeaders,
  engineUnreachable,
  type EngineConnection,
  type RpcClientContext,
  type SessionAccessor,
} from './engine-connection.js'
import {engineErrors} from '@conciv/errors'

export type EngineClient = RouterContractClient<typeof contract, RpcClientContext>

const routeFetch = Symbol('routeFetch')

export function fetchRoute(client: EngineClient & {readonly [routeFetch]?: RouteFetch}): RouteFetch {
  return client[routeFetch] ?? disconnected
}

async function disconnected(): Promise<never> {
  throw engineUnreachable(RPC_UNBOUND_MESSAGE)
}

export type RpcClientOptions = {
  token?: string
  headers?: Record<string, string>
  context?: RpcClientContext
  interceptors?: RPCLinkOptions<RpcClientContext>['interceptors']
}

export function makeRpcClient(apiBase: string, options: RpcClientOptions = {}): EngineClient {
  const target = engineTarget(apiBase, '/rpc', options.token)
  const link = new RPCLink<RpcClientContext>({
    origin: target.origin,
    url: `/${target.pathname.slice(1)}${target.search}`,
    headers: (call) => ({...options.headers, [CONCIV_VERSION_HEADER]: contractManifest.version, ...callHeaders(call)}),
    interceptors: [...(options.interceptors ?? [])],
    plugins: [new ResponseValidationLinkPlugin(contract)],
  })
  const caller = options.context ?? {}
  const client = createORPCClient<EngineClient>({
    call: (path, input, call) => link.call(path, input, {...call, context: {...caller, ...call.context}}),
  })
  const get: RouteFetch = (path, init) => fetch(engineTarget(apiBase, path, options.token), init)
  return Object.assign(client, {[routeFetch]: get})
}

export function engineTooOld(error: unknown): boolean {
  if (!(error instanceof ORPCError)) return false
  return error.cause instanceof ValidationError || error.code === contractCode(engineErrors.NOT_FOUND)
}

export const RPC_UNBOUND_MESSAGE = 'conciv core not connected yet'

export function makeEngineRpcClient(
  connection: () => EngineConnection | undefined,
  from: {session?: SessionAccessor} = {},
): EngineClient {
  const client = createORPCClient<EngineClient>({
    call: async (path, input, options) => {
      const current = connection()
      if (current === undefined) return disconnected()
      const sessionId = from.session?.()
      const context = {...options.context, ...(sessionId ? {concivSessionId: sessionId} : {})}
      return await current.link.call(path, input, {...options, context})
    },
  })
  const get: RouteFetch = (path, init) => connection()?.fetchRoute?.(path, init) ?? disconnected()
  return Object.assign(client, {[routeFetch]: get})
}
