import {createORPCClient, ORPCError} from '@orpc/client'
import {RPCLink, type RPCLinkOptions} from '@orpc/client/fetch'
import {ValidationError, type RouterContractClient} from '@orpc/contract'
import {ResponseValidationLinkPlugin} from '@orpc/contract/plugins'
import {CONCIV_AUTH_TOKEN_QUERY_PARAM, CONCIV_VERSION_HEADER} from '@conciv/types/rpc-types'
import type {BrowserTabId} from '@conciv/types/chat-types'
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
  const target = new URL(`${apiBase}/rpc`)
  if (options.token !== undefined && options.token !== '')
    target.searchParams.set(CONCIV_AUTH_TOKEN_QUERY_PARAM, options.token)
  const link = new RPCLink<RpcClientContext>({
    origin: target.origin,
    url: `/${target.pathname.slice(1)}${target.search}`,
    headers: (call) => ({...options.headers, [CONCIV_VERSION_HEADER]: contractManifest.version, ...callHeaders(call)}),
    interceptors: [...(options.interceptors ?? [])],
    plugins: [new ResponseValidationLinkPlugin(contract)],
  })
  const caller = options.context ?? {}
  return createORPCClient<EngineClient>({
    call: (path, input, call) => link.call(path, input, {...call, context: {...caller, ...call.context}}),
  })
}

export function engineTooOld(error: unknown): boolean {
  if (!(error instanceof ORPCError)) return false
  return error.cause instanceof ValidationError || error.code === contractCode(engineErrors.NOT_FOUND)
}

export const RPC_UNBOUND_MESSAGE = 'conciv core not connected yet'

export function makeEngineRpcClient(
  connection: () => EngineConnection | undefined,
  from: {session?: SessionAccessor; tab?: () => BrowserTabId} = {},
): EngineClient {
  return createORPCClient<EngineClient>({
    call: async (path, input, options) => {
      const current = connection()
      if (current === undefined) throw engineUnreachable(RPC_UNBOUND_MESSAGE)
      const sessionId = from.session?.()
      const tab = from.tab?.()
      const context = {
        ...options.context,
        ...(sessionId ? {concivSessionId: sessionId} : {}),
        ...(tab ? {concivBrowserTab: tab} : {}),
      }
      return await current.link.call(path, input, {...options, context})
    },
  })
}
