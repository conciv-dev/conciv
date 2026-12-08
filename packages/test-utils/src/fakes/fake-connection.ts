import {Procedure, type AnyProcedure, type AnyRouter} from '@orpc/server'
import {RPCHandler} from '@orpc/server/fetch'
import {createORPCClient, ORPCError, type ClientLink, type ClientOptions} from '@orpc/client'
import {RPCLink} from '@orpc/client/fetch'
import {getAsyncIteratorObjectSchemasDetails} from '@orpc/contract'
import {wrapEngineEffect, type UndeclaredError} from '@conciv/protocol/engine-errors'
import {RPC_PREFIX, rpcHandlerOptions, type ServeContext} from '@conciv/serve/rpc-handler-options'
import {
  createConnectionState,
  engineUnreachable,
  REVOKED_SOCKET_CLOSE_CODE,
  transitionConnection,
  type ConnectionEvent,
  type ConnectionState,
} from '@conciv/client'
import type {EngineConnection, EngineTrust, ReachabilityListener, RpcClientContext, TrustListener} from '@conciv/client'
import type {EngineClient} from '@conciv/client'
import {Log} from '@internal/log'
import {Cause} from 'effect'
import {lookup} from './fake-router.js'
import {aborted} from './fake-channel.js'
import type {FakeConnectOptions} from './fake-types.js'

const FAKE_ORIGIN = 'http://fake.engine'
const SOCKET_NOT_OPEN_MESSAGE = 'Cannot send message, WebSocket is not open.'
const CONNECTION_CLOSED_MESSAGE = 'The engine connection closed before the call was answered.'

function makeLoginCode(): string {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] ?? 0)
    .padStart(6, '0')
    .slice(-6)
}

const MAX_CODE_FAILURES = 5

function issueCode(access: Access): string {
  const code = makeLoginCode()
  access.code = code
  access.failures = 0
  return code
}

function refusedTrust(error: unknown): boolean {
  return error instanceof ORPCError && error.code === 'UNAUTHORIZED'
}

export type Access = {
  required: string | undefined
  code: string | undefined
  failures: number
  readonly links: Set<AbortController>
  readonly connections: Set<FakeConnection>
  readonly unanswered: string[]
  up: PromiseWithResolvers<void> | undefined
}

type FakeConnection = {
  readonly connection: EngineConnection
  readonly revoke: () => void
  readonly reachable: (reachable: boolean) => void
}

function accepts(access: Access, token: string | undefined): boolean {
  return access.required === undefined || token === access.required
}

async function reachEngine(access: Access, procedure: AnyProcedure, path: readonly string[]): Promise<void> {
  const dropped = access.up
  if (dropped === undefined) return
  const held =
    path[0] === 'auth' || getAsyncIteratorObjectSchemasDetails(procedure['~orpc'].outputSchemas) !== undefined
  if (!held) throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
  await dropped.promise
}

export function fakeConnection(
  router: AnyRouter,
  access: Access,
  version: () => string | null,
  options: FakeConnectOptions,
): FakeConnection {
  const state: {current: ConnectionState} = {current: {...createConnectionState(options.token), socket: 'open'}}
  const trustListeners = new Set<TrustListener>()
  const reachabilityListeners = new Set<ReachabilityListener>()
  const dispatch = (event: ConnectionEvent): void => {
    const next = transitionConnection(state.current, event)
    state.current = {...next.state, socket: 'open'}
    for (const effect of next.effects) {
      if (effect.type !== 'publish') continue
      const signal = effect.signal
      if (signal.type === 'status') trustListeners.forEach((listener) => listener(signal.status, signal.previous))
      else reachabilityListeners.forEach((listener) => listener(signal.reachable))
    }
  }
  const handler = new RPCHandler<ServeContext>(
    router,
    rpcHandlerOptions({callContext: async () => ({'effect/wrap': wrapEngineEffect(undeclaredEngineError)})}),
  )
  const socket = {
    allows: (path: readonly string[]) => path[0] === 'auth' || accepts(access, state.current.token),
    admit: (token: string) => accepts(access, token),
  }
  const served = async (request: Request): Promise<Response> => {
    const {matched, response} = await handler.handle(request, {
      prefix: RPC_PREFIX,
      context: {origin: FAKE_ORIGIN, callerOrigin: null, engineCaller: false, headers: {}, socket},
    })
    request.signal.throwIfAborted()
    return matched && response !== undefined ? response : new Response(null, {status: 404})
  }
  const wire = new RPCLink<RpcClientContext>({
    origin: FAKE_ORIGIN,
    url: RPC_PREFIX,
    fetch: async (url, init, _callOptions, path) => {
      const procedure = lookup(router, path)
      if (procedure instanceof Procedure) await reachEngine(access, procedure, path)
      return served(new Request(url, init))
    },
  })
  const invoke = async (
    path: readonly string[],
    input: unknown,
    callOptions: ClientOptions<RpcClientContext>,
  ): Promise<unknown> => {
    const sent = state.current.token
    if (!socket.allows(path)) access.unanswered.push(`${path.join('.')} before the browser was trusted`)
    const caller = callOptions.signal
    const lifetime = new AbortController()
    access.links.add(lifetime)
    const release = (): void => {
      access.links.delete(lifetime)
      lifetime.abort()
    }
    const ended = caller === undefined ? lifetime.signal : AbortSignal.any([caller, lifetime.signal])
    ended.addEventListener('abort', release, {once: true})
    const result = await wire.call([...path], input, {...callOptions, signal: ended}).catch((error: unknown) => {
      release()
      if (refusedTrust(error)) dispatch({type: 'unauthorized', token: sent})
      throw error
    })
    if (!isAsyncIterable(result)) {
      release()
      return result
    }
    return heldOpen(result, path, {
      link: lifetime.signal,
      caller,
      release,
      back: () => backAndTrusted(caller),
      reopen: () => invoke(path, input, callOptions),
    })
  }
  const backAndTrusted = async (caller: AbortSignal | undefined): Promise<void> => {
    await Promise.race([access.up?.promise, ...(caller === undefined ? [] : [aborted(caller)])])
    await new Promise<void>((resolve) => {
      if (state.current.trust === 'trusted' || caller?.aborted === true) {
        resolve()
        return
      }
      const stopTrust = trust.subscribe((status) => {
        if (status !== 'trusted') return
        stopTrust()
        caller?.removeEventListener('abort', resolveOnAbort)
        resolve()
      })
      const resolveOnAbort = (): void => {
        stopTrust()
        resolve()
      }
      caller?.addEventListener('abort', resolveOnAbort, {once: true})
    })
  }
  const retried = async (
    path: readonly string[],
    input: unknown,
    callOptions: ClientOptions<RpcClientContext>,
    attempt: number,
  ): Promise<unknown> =>
    invoke(path, input, callOptions).catch(async (error: unknown) => {
      const asked = callOptions.context.shouldRetry
      const again =
        typeof asked === 'function'
          ? await asked({...callOptions, path: [...path], input, attempt, error, lastEventRetry: undefined})
          : asked === true
      if (!again) throw error
      await new Promise((next) => setTimeout(next))
      return retried(path, input, callOptions, attempt + 1)
    })
  const link: ClientLink<RpcClientContext> = {
    call: (path, input, callOptions) => retried(path, input, callOptions, 1),
  }
  const auth = createORPCClient<EngineClient>(link).auth
  const trustWithToken = async (token: string): Promise<boolean> => {
    const {trusted} = await auth.trust({token})
    dispatch(trusted ? {type: 'trusted', token} : {type: 'trust-refused', token})
    return trusted
  }
  const sourced = async (): Promise<string | undefined> =>
    options.tokenSource === undefined ? undefined : options.tokenSource().catch(() => undefined)
  const requestTrust = async (storedOnly: boolean): Promise<boolean> => {
    if (state.current.trust === 'trusted') return true
    const held = state.current.token ?? ''
    if (options.tokenSource === undefined) return trustWithToken(held)
    const {trusted} = await auth.trust({token: held})
    if (trusted) return trustWithToken(held)
    if (storedOnly) return false
    const token = await sourced()
    if (token === undefined) return trustWithToken(held)
    return trustWithToken(token)
  }
  const failWhileDropped = (): void => {
    if (access.up !== undefined) throw new Cause.TimeoutError()
  }
  const trust: EngineTrust = {
    isTrusted: () => state.current.trust === 'trusted',
    status: () => state.current.trust,
    subscribe: (listener) => {
      trustListeners.add(listener)
      return () => trustListeners.delete(listener)
    },
    requestTrust: (requested = {}) => requestTrust(requested.storedOnly ?? false),
    requestTrustWithToken: trustWithToken,
    requestTrustWithCode: async (code) => {
      failWhileDropped()
      const result = await auth.exchange({code})
      if ('token' in result) dispatch({type: 'trusted', token: result.token})
      return result
    },
    requestAuthCode: async (requested = {}) => {
      failWhileDropped()
      await auth.requestCode({reissue: requested.reissue ?? false})
    },
  }
  return {
    connection: {
      link,
      trust,
      reset: () => undefined,
      subscribeReachability: (listener) => {
        reachabilityListeners.add(listener)
        listener(access.up === undefined)
        return () => reachabilityListeners.delete(listener)
      },
      version: async () => version(),
    },
    revoke: () => dispatch({type: 'socket-closed', attempt: state.current.attempt, code: REVOKED_SOCKET_CLOSE_CODE}),
    reachable: (reachable) => reachabilityListeners.forEach((listener) => listener(reachable)),
  }
}

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return typeof value === 'object' && value !== null && Symbol.asyncIterator in value
}

function heldOpen(
  stream: AsyncIterable<unknown>,
  path: readonly string[],
  dropped: DroppedStream,
): AsyncGenerator<unknown> {
  return path[0] === 'chat' ? releasedAtEnd(stream, dropped.release) : reopenedAfterDrop(stream, dropped)
}

type DroppedStream = {
  readonly link: AbortSignal
  readonly caller: AbortSignal | undefined
  readonly release: () => void
  readonly back: () => Promise<void>
  readonly reopen: () => Promise<unknown>
}

async function* releasedAtEnd(stream: AsyncIterable<unknown>, release: () => void): AsyncGenerator<unknown> {
  try {
    yield* stream
  } finally {
    release()
  }
}

async function* reopenedAfterDrop(stream: AsyncIterable<unknown>, dropped: DroppedStream): AsyncGenerator<unknown> {
  const droppedByLink = (): boolean => dropped.link.aborted && dropped.caller?.aborted !== true
  try {
    try {
      yield* stream
    } catch (error) {
      if (!droppedByLink()) throw error
    }
    if (!droppedByLink()) return
    await dropped.back()
    if (dropped.caller?.aborted === true) return
    const reopened = await dropped.reopen()
    if (isAsyncIterable(reopened)) yield* reopened
  } finally {
    dropped.release()
  }
}

const undeclaredEngineError: UndeclaredError = (path, failure) =>
  Log.error('an engine error the procedure does not declare', {path, cause: failure})

export function endLinks(access: Access): void {
  const links = [...access.links]
  access.links.clear()
  links.forEach((lifetime) => lifetime.abort(engineUnreachable(CONNECTION_CLOSED_MESSAGE)))
}

export function authHandlers(access: Access) {
  const issuedToken = (): string => {
    access.required ??= crypto.randomUUID()
    return access.required
  }
  return {
    trust: ({token}: {token: string}) => ({trusted: accepts(access, token)}),
    requestCode: ({reissue}: {reissue?: boolean | undefined}) => {
      if (reissue === true || access.code === undefined) issueCode(access)
      return {expiresAt: Date.now() + 60_000}
    },
    exchange: ({code}: {code: string}) => {
      if (access.code === undefined) {
        issueCode(access)
        return {refused: 'expired' as const}
      }
      if (code === access.code) {
        access.code = undefined
        return {token: issuedToken()}
      }
      access.failures += 1
      if (access.failures < MAX_CODE_FAILURES) return {refused: 'mismatch' as const}
      issueCode(access)
      return {refused: 'expired' as const}
    },
  }
}
