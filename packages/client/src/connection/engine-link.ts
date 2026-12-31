import {contract} from '@conciv/protocol'
import {type EngineTrust, trustedAgain} from './engine-trust.js'
import type {ConnectionStore} from './engine-connection-state.js'
import {callRetryDelayMs, type EngineConnectionTimings} from './engine-connection-machine.js'
import {getAsyncIteratorObjectSchemasDetails, getRouterContract, ProcedureContract} from '@orpc/contract'
import {type ClientLink, type ClientOptions, ORPCError, wrapAsyncIteratorPreservingEventMeta} from '@orpc/client'
import {RetryLinkPlugin, type RetryLinkPluginAttemptOptions, type RetryLinkPluginContext} from '@orpc/client/plugins'
import {
  engineUnreachable,
  EVENT_STREAM_ENDED_MESSAGE,
  SOCKET_NOT_OPEN_MESSAGE,
  unauthorized,
} from './engine-unreachable.js'
import {
  CONCIV_CLIENT_HEADER,
  CONCIV_HARNESS_SESSION_HEADER,
  CONCIV_ORIGIN_HEADER,
  CONCIV_SESSION_HEADER,
  type HarnessSessionId,
} from '@conciv/types/chat-types'
import {
  RPCLinkCodec,
  StandardLink,
  type StandardLinkInterceptor,
  type StandardLinkPlugin,
  type StandardLinkTransport,
  type StandardLinkTransportInterceptor,
} from '@orpc/client/standard'

export type RpcClientContext = RetryLinkPluginContext & {
  concivSessionId?: string
  concivOrigin?: 'hub'
  concivClient?: string
  concivHarnessSessionId?: HarnessSessionId
}

export type EngineLinkSetup = {
  readonly store: ConnectionStore
  readonly timings: EngineConnectionTimings
  readonly lifetime: AbortSignal
  readonly trust: () => EngineTrust | undefined
  readonly attempt: () => AbortSignal | undefined
  readonly send: StandardLinkTransport<RpcClientContext>['send']
  readonly watchWhileOpen: (call: () => Promise<unknown>) => Promise<unknown>
}

const RETRY_PLUGIN = '~retry'
const EVENT_STREAM_PATH = 'event.subscribe'

export function callHeaders(options: ClientOptions<RpcClientContext>): Record<string, string> {
  const {concivSessionId, concivOrigin, concivClient, concivHarnessSessionId} = options.context
  return {
    ...(concivSessionId ? {[CONCIV_SESSION_HEADER]: concivSessionId} : {}),
    ...(concivOrigin ? {[CONCIV_ORIGIN_HEADER]: concivOrigin} : {}),
    ...(concivClient ? {[CONCIV_CLIENT_HEADER]: concivClient} : {}),
    ...(concivHarnessSessionId ? {[CONCIV_HARNESS_SESSION_HEADER]: concivHarnessSessionId} : {}),
  }
}

function isStreamingCall(path: readonly string[]): boolean {
  const procedure = getRouterContract(contract, path)
  return (
    procedure instanceof ProcedureContract &&
    getAsyncIteratorObjectSchemasDetails(procedure['~orpc'].outputSchemas) !== undefined
  )
}

export function isEventIterator(value: unknown): value is AsyncIteratorObject<unknown, unknown, void> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value
}

function withSignal(held: AbortSignal | undefined, added: AbortSignal | undefined): AbortSignal | undefined {
  if (added === undefined) return held
  return held === undefined ? added : AbortSignal.any([held, added])
}

export function makeEngineLink(setup: EngineLinkSetup): ClientLink<RpcClientContext> {
  const {store, timings} = setup
  const disposed = (): boolean => store.current().socket === 'disposed'

  const settled = async (signal: AbortSignal | undefined): Promise<void> => {
    store.dispatch({type: 'socket-needed'})
    const start = store.current()
    if (start.socket === 'open' || start.socket === 'disposed') return
    await store.waitFor(
      (next) =>
        next.socket === 'open' ||
        next.socket === 'closed' ||
        next.socket === 'disposed' ||
        next.attempt !== start.attempt,
      signal,
    )
  }

  const reopened = async (signal: AbortSignal | undefined): Promise<void> => {
    await store.waitFor((next) => next.socket === 'open' || next.socket === 'disposed', signal)
  }

  const refused = <E>(error: E, credential: string | undefined): E => {
    if (unauthorized(error)) store.dispatch({type: 'unauthorized', token: credential})
    return error
  }

  const retriable = (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): boolean =>
    !disposed() && options.signal?.aborted !== true && !(options.error instanceof ORPCError)

  const streamRetriable = (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): boolean => {
    if (!unauthorized(options.error)) return retriable(options)
    refused(options.error, store.current().token)
    return !disposed() && options.signal?.aborted !== true
  }

  const retryDelay = async (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): Promise<number> => {
    if (unauthorized(options.error)) await trustedAgain(setup.trust(), options.signal)
    if (!isStreamingCall(options.path)) {
      const engineError = options.error instanceof ORPCError && !unauthorized(options.error)
      return callRetryDelayMs(engineError, options.attempt, timings)
    }
    await reopened(options.signal)
    return 0
  }

  async function* endedAsDrop(output: AsyncIteratorObject<unknown, unknown, void>, signal: AbortSignal | undefined) {
    yield* output
    if (signal?.aborted === true) return
    store.dispatch({type: 'stream-ended'})
    throw engineUnreachable(EVENT_STREAM_ENDED_MESSAGE)
  }

  const endedInterceptor: StandardLinkInterceptor<RpcClientContext> = async (call) => {
    const output = await call.next()
    if (call.path.join('.') !== EVENT_STREAM_PATH || !isEventIterator(output)) return output
    return endedAsDrop(output, call.signal)
  }

  const eventStreamEnd: StandardLinkPlugin<RpcClientContext> = {
    name: 'conciv-event-stream-end',
    before: [RETRY_PLUGIN],
    init: (options) => ({...options, interceptors: [...(options.interceptors ?? []), endedInterceptor]}),
  }

  const unauthorizedInterceptor: StandardLinkInterceptor<RpcClientContext> = async (options) => {
    const sent = store.current().token
    const output = await options.next().catch((error: unknown) => {
      throw refused(error, sent)
    })
    if (!isEventIterator(output)) return output
    return wrapAsyncIteratorPreservingEventMeta(output, {
      mapError: (error) => refused(error, store.current().token),
    })
  }

  const unauthorizedMapping: StandardLinkPlugin<RpcClientContext> = {
    name: 'conciv-unauthorized',
    after: [RETRY_PLUGIN],
    init: (options) => ({...options, interceptors: [unauthorizedInterceptor, ...(options.interceptors ?? [])]}),
  }

  const boundToSocket: StandardLinkTransportInterceptor<RpcClientContext> = async ({next, ...call}) => {
    await settled(call.request.signal)
    call.request.signal?.throwIfAborted()
    if (store.current().socket !== 'open') throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
    const signal = withSignal(call.request.signal, setup.attempt())
    return next({...call, request: {...call.request, signal}})
  }

  const transport: StandardLinkTransport<RpcClientContext> = {send: setup.send}

  const rpc = new StandardLink<RpcClientContext>(new RPCLinkCodec({headers: callHeaders}), transport, {
    transportInterceptors: [boundToSocket],
    plugins: [
      new RetryLinkPlugin<RpcClientContext>({
        default: {retry: Number.POSITIVE_INFINITY, retryDelay, shouldRetry: retriable},
      }),
      eventStreamEnd,
      unauthorizedMapping,
    ],
  })

  const announcedRetry = (onRetry: RpcClientContext['onRetry']): Pick<RpcClientContext, 'retryDelay' | 'onRetry'> => {
    const announced: {retryOutcome: ReturnType<NonNullable<RpcClientContext['onRetry']>>} = {retryOutcome: undefined}
    return {
      retryDelay: (attempt) => {
        announced.retryOutcome = onRetry?.(attempt)
        return retryDelay(attempt)
      },
      onRetry: () => {
        const {retryOutcome} = announced
        announced.retryOutcome = undefined
        return retryOutcome
      },
    }
  }

  return {
    call: (path, input, options) => {
      store.dispatch({type: 'socket-needed'})
      if (isStreamingCall(path))
        return setup.watchWhileOpen(() =>
          rpc.call(path, input, {
            ...options,
            signal: withSignal(options.signal, setup.lifetime),
            context: {shouldRetry: streamRetriable, ...options.context, ...announcedRetry(options.context.onRetry)},
          }),
        )
      const deadline = Date.now() + timings.callDeadlineMs
      const asked = options.context.shouldRetry
      const callerRetries = async (
        attempt: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>,
      ): Promise<boolean> => {
        if (asked === undefined) return Date.now() < deadline && retriable(attempt)
        return typeof asked === 'function' ? asked(attempt) : asked
      }
      const shouldRetry = async (attempt: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): Promise<boolean> => {
        if (disposed() || !(await callerRetries(attempt))) return false
        if (unauthorized(attempt.error)) refused(attempt.error, store.current().token)
        return true
      }
      return rpc.call(path, input, {...options, context: {...options.context, shouldRetry}})
    },
  }
}
