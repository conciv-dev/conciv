import {AsyncIteratorClass, ORPCError} from '@orpc/server'
import type {RPCHandlerCodecOptions, StandardHandlerOptions} from '@orpc/server/standard'
import {getEvlogLogger, type EvlogLoggerContext} from '@orpc/evlog'
import type {RequestLogger} from 'evlog'
import {valid} from 'semver'
import {z} from 'zod'
import {ENGINE_ERROR_STATUS} from '@conciv/protocol'
import {CONCIV_VERSION_HEADER, type RpcContext, type RpcHeaders} from '@conciv/types/rpc-types'

const MAX_UNSENT_BYTES = 8 * 1024 * 1024

const SLOW_CONSUMER_MESSAGE = 'the reader fell too far behind the stream'

export const RPC_PREFIX = '/rpc'

const ClientVersionSchema = z
  .string()
  .max(64)
  .refine((value) => valid(value) === value.split('+')[0])
  .optional()
  .catch(undefined)

export type ServeContext = RpcContext & EvlogLoggerContext

export type RpcHandlerOptions = StandardHandlerOptions<ServeContext> & RPCHandlerCodecOptions<ServeContext>

export type SocketStreams = {revoked: AbortSignal; replies: Set<Promise<boolean>>; unsent: () => number}

function isEventIterator(value: unknown): value is AsyncIteratorObject<unknown, unknown, void> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value
}

function slowConsumer(): ORPCError<'SLOW_CONSUMER', {capacity: number}> {
  return new ORPCError('SLOW_CONSUMER', {message: SLOW_CONSUMER_MESSAGE, data: {capacity: MAX_UNSENT_BYTES}})
}

function guardedStream(
  stream: AsyncIteratorObject<unknown, unknown, void>,
  streams: SocketStreams,
): AsyncIteratorClass<unknown, unknown> {
  const {revoked} = streams
  const refused = Promise.withResolvers<never>()
  refused.promise.catch(() => undefined)
  const refuse = (): void => refused.reject(revoked.reason)
  revoked.addEventListener('abort', refuse, {once: true})
  if (revoked.aborted) refuse()
  return new AsyncIteratorClass(
    () =>
      streams.unsent() > MAX_UNSENT_BYTES
        ? Promise.reject(slowConsumer())
        : Promise.race([stream.next(), refused.promise]),
    async () => {
      revoked.removeEventListener('abort', refuse)
      void stream.return?.()?.catch(() => undefined)
    },
  )
}

function heldUntilReplied(streams: SocketStreams, replied: Promise<boolean> | undefined): void {
  if (replied === undefined) return
  streams.replies.add(replied)
  void replied.finally(() => streams.replies.delete(replied))
}

function endedOnRevoke(signal: AbortSignal | undefined, streams: SocketStreams | undefined): AbortSignal | undefined {
  if (streams === undefined) return signal
  return AbortSignal.any(signal === undefined ? [streams.revoked] : [signal, streams.revoked])
}

function abortedOnLeave(signal: AbortSignal | undefined): AbortSignal | undefined {
  if (signal === undefined) return undefined
  const left = new AbortController()
  const leave = (): void => {
    const {reason} = signal
    left.abort(new DOMException(reason instanceof Error ? reason.message : String(reason), 'AbortError'))
  }
  if (signal.aborted) leave()
  else signal.addEventListener('abort', leave, {once: true})
  return left.signal
}

export type RpcCallContext = (logger: RequestLogger | undefined) => Promise<object>

export type RpcHandlerSetup = {
  callContext?: RpcCallContext
  plugins?: RpcHandlerOptions['plugins']
}

export function rpcHandlerOptions(setup: RpcHandlerSetup, streams?: SocketStreams): RpcHandlerOptions {
  const {callContext, plugins = []} = setup
  return {
    errorStatusMap: ENGINE_ERROR_STATUS,
    plugins,
    routingInterceptors: [
      async (options) =>
        options.next({
          ...options,
          request: {...options.request, signal: endedOnRevoke(abortedOnLeave(options.request.signal), streams)},
          context: {
            ...options.context,
            headers: {...options.context.headers, ...options.request.headers},
            clientVersion: readClientVersion(options.request.headers),
            ...(await callContext?.(getEvlogLogger(options.context))),
          },
        }),
    ],
    clientInterceptors: [
      (options) => {
        if (options.context.socket?.allows(options.path) === false) {
          throw new ORPCError('UNAUTHORIZED', {message: 'this connection is not trusted'})
        }
        return options.next()
      },
      async (options) => {
        const output = await options.next()
        if (streams === undefined || !isEventIterator(output)) return output
        heldUntilReplied(streams, options.context.replied)
        return guardedStream(output, streams)
      },
    ],
  }
}

function readClientVersion(headers: RpcHeaders): string | undefined {
  const value = headers[CONCIV_VERSION_HEADER]
  return ClientVersionSchema.parse(Array.isArray(value) ? value[0] : value)
}
