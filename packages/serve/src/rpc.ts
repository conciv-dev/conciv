import {ServerResponse} from 'node:http'
import {ORPCError, type AnyRouter} from '@orpc/server'
import {RPCHandler} from '@orpc/server/fetch'
import {RPCHandler as WebsocketRPCHandler, type WebSocketLike} from '@orpc/server/websocket'
import type {Context, MiddlewareHandler} from 'hono'
import type {WSContext, WSEvents, WSMessageReceive} from 'hono/ws'
import {EvlogHandlerPlugin, getEvlogLogger} from '@orpc/evlog'
import type {DrainContext, RequestLogger} from 'evlog'
import {z} from 'zod'
import {serveErrors} from '@conciv/errors'
import {failureText, SOCKET_TRUST_FRAME, SocketTrustFrameSchema, type SocketTrustFrame} from '@conciv/protocol'
import type {RpcContext, RpcHeaders, RpcSocketTrust} from '@conciv/types/rpc-types'
import {
  RPC_PREFIX,
  rpcHandlerOptions,
  type RpcHandlerSetup,
  type ServeContext,
  type SocketStreams,
} from './rpc-handler-options.js'

type RpcServeSetup = {
  callContext?: (logger: RequestLogger | undefined) => Promise<object>
  drain?: (event: DrainContext) => void
}

function handlerSetup({callContext, drain}: RpcServeSetup): RpcHandlerSetup {
  return {
    plugins: drain === undefined ? [] : [new EvlogHandlerPlugin<ServeContext>({drain, logAbort: true})],
    ...(callContext === undefined
      ? {}
      : {callContext: async (context: ServeContext) => callContext(getEvlogLogger(context))}),
  }
}

const ADAPTER_REFUSED_STATUS = 500

const SOCKET_OPEN = 1

const REVOKED_MESSAGE = 'this browser is no longer trusted'

const UnsentBytesSchema = z.object({bufferedAmount: z.number()})

const TRUST_FRAME_PREFIX = JSON.stringify({type: SOCKET_TRUST_FRAME}).slice(0, -1)

export type UpgradeWebSocket = (createEvents: (c: Context) => WSEvents) => MiddlewareHandler

export type RpcSocketGate = {
  trust: RpcSocketTrust
  engineCaller: boolean
  open: (socket: Pick<WSContext<unknown>, 'close'>) => void
  present: (frame: SocketTrustFrame) => void
  close: () => void
}

function rpcConnectionContext(
  requestUrl: string,
  callerOrigin: string | null,
  engineCaller: boolean,
  headers: RpcHeaders = {},
): RpcContext {
  return {origin: new URL(requestUrl).origin, callerOrigin, engineCaller, headers}
}

export function rpcFetchMiddleware(
  router: AnyRouter,
  options: RpcServeSetup & {engineCaller?: (c: Context) => boolean} = {},
): MiddlewareHandler {
  const handler = new RPCHandler<ServeContext>(router, rpcHandlerOptions(handlerSetup(options)))
  return async (c, next) => {
    const {matched, response} = await handler.handle(c.req.raw, {
      prefix: RPC_PREFIX,
      context: {
        ...rpcConnectionContext(c.req.url, c.req.header('origin') ?? null, options.engineCaller?.(c) ?? false),
        replied: responseWritten(c.env?.outgoing),
      },
    })
    if (matched && response) return c.newResponse(response.body, response)
    await next()
  }
}

function responseWritten(outgoing: unknown): Promise<boolean> | undefined {
  if (!(outgoing instanceof ServerResponse)) return undefined
  if (outgoing.closed) return Promise.resolve(outgoing.writableFinished)
  return new Promise((resolve) => outgoing.once('close', () => resolve(outgoing.writableFinished)))
}

function peerFrame(data: WSMessageReceive): string | ArrayBuffer | null {
  if (typeof data === 'string') return data
  if (data instanceof ArrayBuffer) return data
  return null
}

function trustFrame(frame: string | ArrayBuffer): SocketTrustFrame | null {
  if (typeof frame !== 'string' || !frame.startsWith(TRUST_FRAME_PREFIX)) return null
  const parsed = SocketTrustFrameSchema.safeParse(parsedJson(frame))
  return parsed.success ? parsed.data : null
}

function parsedJson(frame: string): unknown {
  try {
    return JSON.parse(frame)
  } catch {
    return null
  }
}

function upgradeHeaders(c: Context): RpcHeaders {
  return {'user-agent': c.req.header('user-agent')}
}

function unsentBytes(socket: WSContext<unknown> | null): number {
  const raw = UnsentBytesSchema.safeParse(socket?.raw)
  return raw.success ? raw.data.bufferedAmount : 0
}

function peerSocket(held: {socket: WSContext<unknown> | null}): WebSocketLike {
  return {send: (data) => held.socket?.send(data)}
}

export function rpcWebsocketRoute(
  router: AnyRouter,
  options: RpcServeSetup & {
    upgrade: UpgradeWebSocket
    onError?: (message: string) => void
    gate?: (c: Context) => RpcSocketGate
  },
): MiddlewareHandler {
  const route = options.upgrade((c) => {
    const revocation = new AbortController()
    const held: {socket: WSContext<unknown> | null} = {socket: null}
    const streams: SocketStreams = {
      revoked: revocation.signal,
      replies: new Set(),
      unsent: () => unsentBytes(held.socket),
    }
    const handler = new WebsocketRPCHandler<ServeContext>(router, rpcHandlerOptions(handlerSetup(options), streams))
    const gate = options.gate?.(c)
    const connection = rpcConnectionContext(
      c.req.url,
      c.req.header('origin') ?? null,
      gate?.engineCaller ?? false,
      upgradeHeaders(c),
    )
    const context = gate === undefined ? connection : {...connection, socket: gate.trust}
    const peer = peerSocket(held)
    const closePeer = (): void => {
      handler
        .close(peer)
        .catch((error: unknown) => options.onError?.(`rpc ws peer close failed: ${failureText(error)}`))
    }
    return {
      onOpen: (_event, ws) => {
        held.socket = ws
        gate?.open({
          close: (code, reason) => {
            revocation.abort(new ORPCError('UNAUTHORIZED', {message: REVOKED_MESSAGE}))
            void Promise.allSettled(streams.replies).then(() => ws.close(code, reason))
          },
        })
      },
      onMessage: (event, ws) => {
        held.socket = ws
        const frame = peerFrame(event.data)
        if (frame === null) return
        const trust = trustFrame(frame)
        if (trust !== null) {
          gate?.present(trust)
          return
        }
        const replying = Promise.withResolvers<boolean>()
        const refuse = (reason: string): void => {
          replying.resolve(false)
          options.onError?.(`rpc ws frame rejected: ${reason}`)
          closePeer()
          ws.close(1011, 'rpc frame rejected')
        }
        handler.message(peer, frame, {context: {...context, replied: replying.promise}}).then(
          ({matched}) => {
            if (!matched) return refuse('not an rpc message')
            replying.resolve(ws.readyState === SOCKET_OPEN)
          },
          (error: unknown) => refuse(failureText(error)),
        )
      },
      onClose: () => {
        gate?.close()
        closePeer()
      },
    }
  })
  return async (c, next) => {
    const adapted = {handled: false}
    const response = await route(c, async () => {
      adapted.handled = true
      await next()
    })
    const upgrading = c.req.header('upgrade')?.toLowerCase() === 'websocket'
    const refused = response instanceof Response && response.status === ADAPTER_REFUSED_STATUS
    if (adapted.handled || !upgrading || !refused) return response
    const failure = serveErrors.SPLIT_ADAPTER()
    options.onError?.(`${failure.message} ${failure.fix}`)
    throw failure
  }
}
