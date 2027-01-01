export * from './settings/settings.js'
export type {SelectedEvent, SubscribeOptions} from './plugin/shared-events.js'
export type {PluginInfo} from './plugin/plugin-info.js'
export type {ClientConnectionOptions, ClientConnectionStatus, ConcivClient, ConcivEvent} from './plugin/conciv.js'
export type {
  PluginClient,
  PluginQueryKey,
  RpcApi,
  RpcArguments,
  RpcCallOptions,
  RpcEventPayload,
  RpcMethod,
  RpcQueryArguments,
  RpcQueryKey,
} from './plugin/rpc.js'
export type {RpcApi as EffectRpcApi, RpcClient as EffectRpcClient} from './plugin/effect-rpc.js'
export type {ServerRef, Servers} from './plugin/servers.js'
export {Conciv} from './plugin/conciv.js'
export {makeRpc, pluginQueryKey, rpcMethod} from './plugin/rpc.js'
export * from './connection/browser-transport.js'
export {
  type EngineClient,
  type RpcClientOptions,
  engineTooOld,
  makeEngineRpcClient,
  makeRpcClient,
  RPC_UNBOUND_MESSAGE,
} from './connection/rpc-client.js'
export * from './chat/chat-connection.js'
export * from './connection/reachability.js'
export {minDelay} from './min-delay.js'
export {
  QueryClient,
  QueryClientProvider,
  isCancelledError,
  keepPreviousData,
  mutationOptions,
  queryOptions,
  MutationObserver as QueryMutationObserver,
  useInfiniteQuery,
  useIsFetching,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type CreateMutationResult,
  type QueryKey,
  type UseQueryResult,
} from '@tanstack/solid-query'
import {type AnyNestedClient, safe} from '@orpc/client'
import type {EngineClient} from './connection/rpc-client.js'
import {type ChatSession, createChatSession} from './chat.js'
import {chatConnection, type ChatConnectionOptions} from './chat/chat-connection.js'
export type {ChatSession} from './chat.js'
import {minDelay} from './min-delay.js'
import {engineErrors} from '@conciv/errors'
import {contractCode} from '@conciv/protocol'
import {MIN_DELAY, type MinDelayTiming} from '@conciv/types/min-delay'
import {createTanstackQueryUtils, type RouterUtils} from '@orpc/tanstack-query'

export type QueryUtilsOptions = {readonly minDelay?: MinDelayTiming}

export function makeRouterUtils<Router extends AnyNestedClient>(
  client: Router,
  options: QueryUtilsOptions = {},
): RouterUtils<Router> {
  const timing = options.minDelay ?? MIN_DELAY
  return createTanstackQueryUtils(client, {
    queryInterceptors: [
      ({fnContext, next}) =>
        fnContext.client.getQueryData(fnContext.queryKey) === undefined ? minDelay(next(), timing) : next(),
    ],
    mutationInterceptors: [({next}) => minDelay(next(), timing)],
  })
}

export function makeQueryUtils(
  client: Omit<EngineClient, 'event'>,
  options: QueryUtilsOptions = {},
): RouterUtils<Omit<EngineClient, 'event'>> {
  return makeRouterUtils(client, options)
}

export type QueryUtils = ReturnType<typeof makeQueryUtils>

export type UseChatSessionOptions = {
  rpc: EngineClient
  sessionId: string
  connection?: ChatConnectionOptions
  onError?: (error: Error) => void
}

export function useChatSession(options: UseChatSessionOptions): ChatSession {
  return createChatSession({
    sessionId: options.sessionId,
    onError: options.onError,
    connect: (session) =>
      chatConnection(options.rpc, options.sessionId, {
        ...options.connection,
        onLifecycle: (lifecycle) => {
          options.connection?.onLifecycle?.(lifecycle)
          session.onLifecycle(lifecycle)
        },
        onHydrated: (hydration) => {
          options.connection?.onHydrated?.(hydration)
          session.onHydrated(hydration)
        },
        onRunError: () => {
          options.connection?.onRunError?.()
          session.onRunError()
        },
        onRunEnded: (runId) => {
          options.connection?.onRunEnded?.(runId)
          session.onRunEnded(runId)
        },
        onLiveAgain: () => {
          options.connection?.onLiveAgain?.()
          session.onLiveAgain()
        },
        onOutsideCall: (call) => {
          options.connection?.onOutsideCall?.(call)
          session.onOutsideCall(call)
        },
        joinsRun: session.joinsRun,
      }),
    stop: (runIds) => options.rpc.chat.stop({sessionId: options.sessionId, runIds}),
    decide: async (approvalId, reply) => {
      const answer = await safe(options.rpc.chat.permissionDecision({sessionId: options.sessionId, approvalId, reply}))
      if (answer.isSuccess) return
      if (answer.definedError?.code === contractCode(engineErrors.UNKNOWN_REQUEST)) return
      throw answer.error
    },
  })
}
