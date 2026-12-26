import {createORPCClient, ORPCError} from '@orpc/client'
import {RPCLink, type RPCLinkOptions} from '@orpc/client/fetch'
import {ValidationError, type RouterContractClient} from '@orpc/contract'
import {ResponseValidationLinkPlugin} from '@orpc/contract/plugins'
import {callRoute, engineTarget} from './plugin-route.js'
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

export type RpcClientOptions = {
  token?: string
  headers?: Record<string, string>
  context?: RpcClientContext
  interceptors?: RPCLinkOptions<RpcClientContext>['interceptors']
}

export function makeRpcClient(apiBase: string, options: RpcClientOptions = {}): EngineClient {
  const link = new RPCLink<RpcClientContext>({
    ...engineTarget(`${apiBase}/rpc`, options.token),
    headers: (call) => ({...options.headers, [CONCIV_VERSION_HEADER]: contractManifest.version, ...callHeaders(call)}),
    interceptors: [...(options.interceptors ?? [])],
    plugins: [new ResponseValidationLinkPlugin(contract)],
  })
  const caller = options.context ?? {}
  return createORPCClient<EngineClient>({
    call: (path, input, call) => {
      const request = {...call, context: {...caller, ...call.context}}
      if (request.context.pluginRoute)
        return callRoute(request.context.pluginRoute, {
          target: engineTarget(apiBase, options.token),
          input,
          options: request,
        })
      return link.call(path, input, request)
    },
  })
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
  return createORPCClient<EngineClient>({
    call: async (path, input, options) => {
      const current = connection()
      if (current === undefined) throw engineUnreachable(RPC_UNBOUND_MESSAGE)
      const sessionId = from.session?.()
      const context = {...options.context, ...(sessionId ? {concivSessionId: sessionId} : {})}
      return await current.link.call(path, input, {...options, context})
    },
  })
}
