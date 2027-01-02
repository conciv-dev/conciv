import {trustedAgain} from './trust.js'
import {contract} from '@conciv/protocol'
import type {EngineTrust} from './trust.js'
import {ResponseValidationLinkPlugin} from '@orpc/contract/plugins'
import {callRetryDelayMs, type EngineConnectionTimings} from './timings.js'
import {engineUnreachable, EVENT_STREAM_ENDED_MESSAGE, unauthorized} from './unreachable.js'
import {getAsyncIteratorObjectSchemasDetails, getRouterContract, ProcedureContract} from '@orpc/contract'
import {type ClientLink, type ClientOptions, ORPCError, wrapAsyncIteratorPreservingEventMeta} from '@orpc/client'
import {RetryLinkPlugin, type RetryLinkPluginAttemptOptions, type RetryLinkPluginContext} from '@orpc/client/plugins'
import {
  RPCLinkCodec,
  StandardLink,
  type StandardLinkInterceptor,
  type StandardLinkPlugin,
  type StandardLinkTransport,
} from '@orpc/client/standard'
import {
  CONCIV_CLIENT_HEADER,
  CONCIV_HARNESS_SESSION_HEADER,
  CONCIV_ORIGIN_HEADER,
  CONCIV_SESSION_HEADER,
  type HarnessSessionId,
} from '@conciv/types/chat-types'

export type RpcClientContext = RetryLinkPluginContext & {
  concivSessionId?: string
  concivOrigin?: 'hub'
  concivClient?: string
  concivHarnessSessionId?: HarnessSessionId
}

export type SessionAccessor = () => string | null

export type EngineLinkSetup = {
  readonly timings: EngineConnectionTimings
  readonly lifetime: AbortSignal
  readonly trust: () => EngineTrust
  readonly token: () => string | undefined
  readonly refused: (token: string | undefined) => void
  readonly ended: () => void
  readonly send: StandardLinkTransport<RpcClientContext>['send']
  readonly reopened: (signal: AbortSignal | undefined) => Promise<void>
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

export function withSignal(held: AbortSignal | undefined, added: AbortSignal | undefined): AbortSignal | undefined {
  if (added === undefined) return held
  return held === undefined ? added : AbortSignal.any([held, added])
}

export function makeEngineLink(setup: EngineLinkSetup): ClientLink<RpcClientContext> {
  const {timings} = setup
  const disposed = (): boolean => setup.lifetime.aborted

  const refused = <E>(error: E, credential: string | undefined): E => {
    if (unauthorized(error)) setup.refused(credential)
    return error
  }

  const retriable = (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): boolean =>
    !disposed() && options.signal?.aborted !== true && !(options.error instanceof ORPCError)

  const streamRetriable = (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): boolean => {
    if (!unauthorized(options.error)) return retriable(options)
    refused(options.error, setup.token())
    return !disposed() && options.signal?.aborted !== true
  }

  const retryDelay = async (options: RetryLinkPluginAttemptOptions<RetryLinkPluginContext>): Promise<number> => {
    if (unauthorized(options.error)) await trustedAgain(setup.trust(), options.signal)
    if (!isStreamingCall(options.path)) {
      const engineError = options.error instanceof ORPCError && !unauthorized(options.error)
      return callRetryDelayMs(engineError, options.attempt, timings)
    }
    await setup.reopened(options.signal)
    return 0
  }

  async function* endedAsDrop(output: AsyncIteratorObject<unknown, unknown, void>, signal: AbortSignal | undefined) {
    yield* output
    if (signal?.aborted === true) return
    setup.ended()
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
    const sent = setup.token()
    const output = await options.next().catch((error: unknown) => {
      throw refused(error, sent)
    })
    if (!isEventIterator(output)) return output
    return wrapAsyncIteratorPreservingEventMeta(output, {mapError: (error) => refused(error, setup.token())})
  }

  const unauthorizedMapping: StandardLinkPlugin<RpcClientContext> = {
    name: 'conciv-unauthorized',
    after: [RETRY_PLUGIN],
    init: (options) => ({...options, interceptors: [unauthorizedInterceptor, ...(options.interceptors ?? [])]}),
  }

  const rpc = new StandardLink<RpcClientContext>(
    new RPCLinkCodec({headers: callHeaders}),
    {send: setup.send},
    {
      plugins: [
        new RetryLinkPlugin<RpcClientContext>({
          default: {retry: Number.POSITIVE_INFINITY, retryDelay, shouldRetry: retriable},
        }),
        eventStreamEnd,
        unauthorizedMapping,
        new ResponseValidationLinkPlugin<RpcClientContext>(contract),
      ],
    },
  )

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
        if (unauthorized(attempt.error)) refused(attempt.error, setup.token())
        return true
      }
      return rpc.call(path, input, {...options, context: {...options.context, shouldRetry}})
    },
  }
}
