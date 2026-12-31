import {engineErrors} from '@conciv/errors'
import {contract, contractCode} from '@conciv/protocol'
import {createORPCClient, ORPCError} from '@orpc/client'
import {CONCIV_VERSION_HEADER} from '@conciv/types/rpc-types'
import {RPCLink, type RPCLinkOptions} from '@orpc/client/fetch'
import {engineTarget, type RouteFetch} from './plugin-route.js'
import {ResponseValidationLinkPlugin} from '@orpc/contract/plugins'
import {type RouterContractClient, ValidationError} from '@orpc/contract'
import contractManifest from '../../../protocol/package.json' with {type: 'json'}
import {
  callHeaders,
  type EngineConnection,
  engineUnreachable,
  type RpcClientContext,
  type SessionAccessor,
} from './engine-connection.js'

export type EngineClient = RouterContractClient<typeof contract, RpcClientContext>

type RoutedEngineClient = EngineClient & {
  readonly fetchRoute: RouteFetch
  readonly lifetime?: () => AbortSignal | undefined
}

export function rpcGroups(raw: EngineClient): EngineClient {
  return {
    auth: raw.auth,
    sessions: raw.sessions,
    tabs: raw.tabs,
    settings: raw.settings,
    drafts: raw.drafts,
    markers: raw.markers,
    chat: raw.chat,
    registry: raw.registry,
    meta: raw.meta,
    skill: raw.skill,
    agent: raw.agent,
    fs: raw.fs,
    plugin: raw.plugin,
    credential: raw.credential,
    integration: raw.integration,
    experimental: raw.experimental,
    event: raw.event,
    logs: raw.logs,
    history: raw.history,
    runs: raw.runs,
  }
}

export async function disconnected(): Promise<never> {
  throw engineUnreachable(RPC_UNBOUND_MESSAGE)
}

export type RpcClientOptions = {
  token?: string
  headers?: Record<string, string>
  context?: RpcClientContext
  interceptors?: RPCLinkOptions<RpcClientContext>['interceptors']
}

export function makeRpcClient(apiBase: string, options: RpcClientOptions = {}): RoutedEngineClient {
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
  const fetchRoute: RouteFetch = (path, init) => fetch(engineTarget(apiBase, path, options.token), init)
  return {...rpcGroups(client), fetchRoute}
}

export function engineTooOld(error: unknown): boolean {
  if (!(error instanceof ORPCError)) return false
  return error.cause instanceof ValidationError || error.code === contractCode(engineErrors.NOT_FOUND)
}

export const RPC_UNBOUND_MESSAGE = 'conciv core not connected yet'

export function makeEngineRpcClient(
  connection: () => EngineConnection | undefined,
  from: {session?: SessionAccessor} = {},
): RoutedEngineClient {
  const client = createORPCClient<EngineClient>({
    call: async (path, input, options) => {
      const current = connection()
      if (current === undefined) return disconnected()
      const sessionId = from.session?.()
      const context = {...options.context, ...(sessionId ? {concivSessionId: sessionId} : {})}
      return await current.link.call(path, input, {...options, context})
    },
  })
  const fetchRoute: RouteFetch = (path, init) => connection()?.fetchRoute?.(path, init) ?? disconnected()
  return {...rpcGroups(client), fetchRoute, lifetime: () => connection()?.lifetime}
}
