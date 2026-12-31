import {z} from 'zod'
import type {ClientLink} from '@orpc/client'
import {focusManager} from '@tanstack/query-core'
import {SOCKET_TRUST_FRAME} from '@conciv/protocol'
import {CONCIV_VERSION_HEADER} from '@conciv/types/rpc-types'
import {engineTarget, type RouteFetch} from './plugin-route.js'
import type {StandardLinkTransport} from '@orpc/client/standard'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {type EngineTrust, makeEngineTrust} from './engine-trust.js'
import {type WebSocketLike, WebSocketLinkTransport} from '@orpc/client/websocket'
import {isEventIterator, makeEngineLink, type RpcClientContext} from './engine-link.js'
import {makeConnectionStore, type ReachabilityListener} from './engine-connection-state.js'
import {
  connectToken,
  type EngineTokenSource,
  forgetToken,
  readStoredToken,
  rpcSocketUrl,
  storeToken,
  watchStoredTokens,
} from './engine-token.js'
import {
  CONNECTION_CLOSED_MESSAGE,
  CONNECTION_DISPOSED_MESSAGE,
  engineUnreachable,
  reportFault,
  SOCKET_NOT_OPEN_MESSAGE,
} from './engine-unreachable.js'
import {
  type ConnectionEffect,
  createConnectionState,
  defaultEngineConnectionTimings,
  type EngineConnectionTimings,
  MIN_UPTIME_MS,
  type PageEvent,
} from './engine-connection-machine.js'

export type SessionAccessor = () => string | null

export type PageSource = () => BrowserTab | undefined

export type EngineConnectionSetup = {
  readonly timings?: EngineConnectionTimings
  readonly token?: string
  readonly tokenSource?: EngineTokenSource
  readonly page?: PageSource
}

export type EngineConnection = {
  readonly link: ClientLink<RpcClientContext>
  readonly fetchRoute?: RouteFetch
  readonly trust: EngineTrust
  readonly reset: () => void
  readonly subscribeReachability: (listener: ReachabilityListener) => () => void
  readonly version: () => Promise<string | null>
}

export type BrowserEngineConnection = EngineConnection & {readonly dispose: () => void}

const NORMAL_CLOSE_CODE = 1000
const ABNORMAL_CLOSE_CODE = 1006
const WEBSOCKET_OPEN = 1
const HEALTH_PATH = '/health'

const EngineHealthSchema = z.object({ok: z.literal(true)})

type SocketAttempt = {
  readonly number: number
  readonly socket: WebSocket
  readonly frames: WebSocketLike
  readonly transport: WebSocketLinkTransport<RpcClientContext>
  readonly released: AbortController
  opening: ReturnType<typeof setTimeout> | undefined
}

function pageFocus(focused: boolean): PageEvent {
  return focused ? {type: 'page-visible'} : {type: 'page-hidden'}
}

function guardedSocket(socket: WebSocket): WebSocketLike {
  return {
    addEventListener: (type: string, listener: EventListenerOrEventListenerObject) =>
      socket.addEventListener(type, listener),
    removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) =>
      socket.removeEventListener(type, listener),
    get readyState() {
      return socket.readyState
    },
    send: (data) => {
      if (socket.readyState !== WEBSOCKET_OPEN) return
      socket.send(data)
    },
  }
}

async function* heldWhileOpen<A>(output: AsyncIterable<A>, release: () => void): AsyncGenerator<A> {
  try {
    yield* output
  } finally {
    release()
  }
}

export function makeEngineConnection(key: string, setup: EngineConnectionSetup = {}): BrowserEngineConnection {
  const timings = setup.timings ?? defaultEngineConnectionTimings
  const lifetime = new AbortController()
  const held: {attempt: SocketAttempt | undefined} = {attempt: undefined}
  const timers: {retry: ReturnType<typeof setTimeout> | undefined; uptime: ReturnType<typeof setTimeout> | undefined} =
    {retry: undefined, uptime: undefined}
  const health: {asked: AbortController | undefined} = {asked: undefined}
  const idle: {watchers: number; timer: ReturnType<typeof setTimeout> | undefined} = {watchers: 0, timer: undefined}

  const store = makeConnectionStore(createConnectionState(readStoredToken(key), timings), (effect) => perform(effect))

  const rearmIdle = (): void => {
    clearTimeout(idle.timer)
    idle.timer = undefined
    if (idle.watchers < 1) return
    idle.timer = setTimeout(() => store.dispatch({type: 'stalled'}), timings.idleTimeoutMs)
  }

  const watchWhileOpen = async (call: () => Promise<unknown>): Promise<unknown> => {
    idle.watchers += 1
    rearmIdle()
    const watched = {released: false}
    const release = (): void => {
      if (watched.released) return
      watched.released = true
      idle.watchers -= 1
      rearmIdle()
    }
    const output = await call().catch((error: unknown) => {
      release()
      throw error
    })
    if (!isEventIterator(output)) {
      release()
      return output
    }
    return heldWhileOpen(output, release)
  }

  const closeAttempt = (): void => {
    health.asked?.abort()
    health.asked = undefined
    const attempt = held.attempt
    if (attempt === undefined) return
    clearTimeout(attempt.opening)
    attempt.opening = undefined
    attempt.socket.close(NORMAL_CLOSE_CODE)
  }

  const releaseAttempt = (): void => {
    held.attempt?.released.abort(engineUnreachable(CONNECTION_CLOSED_MESSAGE))
  }

  const readPage = (): BrowserTab | undefined => {
    try {
      return setup.page?.()
    } catch (error) {
      reportFault(error)
      return undefined
    }
  }

  const sendTrustFrame = (token: string | undefined): void => {
    held.attempt?.frames.send(JSON.stringify({type: SOCKET_TRUST_FRAME, token, page: readPage()}))
  }

  const openSocket = async (attempt: number): Promise<void> => {
    const token = await connectToken(setup.token, setup.tokenSource)
    if (lifetime.signal.aborted || store.current().attempt !== attempt) return
    const closed = (code: number): void => {
      clearTimeout(opening)
      store.dispatch({type: 'socket-closed', attempt, code})
    }
    const socket = new WebSocket(rpcSocketUrl(key, token))
    const frames = guardedSocket(socket)
    const opening = setTimeout(() => {
      socket.close(NORMAL_CLOSE_CODE)
      closed(ABNORMAL_CLOSE_CODE)
    }, timings.openTimeoutMs)
    held.attempt = {
      number: attempt,
      socket,
      frames,
      transport: new WebSocketLinkTransport<RpcClientContext>({connect: () => frames}),
      released: new AbortController(),
      opening,
    }
    socket.addEventListener('open', () => {
      clearTimeout(opening)
      if (held.attempt?.number === attempt) held.attempt.opening = undefined
      store.dispatch({type: 'socket-opened', attempt})
    })
    socket.addEventListener('message', rearmIdle)
    socket.addEventListener('close', (event) => closed(event.code))
    socket.addEventListener('error', () => closed(ABNORMAL_CLOSE_CODE))
  }

  const checkHealth = (attempt: number): void => {
    health.asked?.abort()
    const asked = new AbortController()
    health.asked = asked
    const deadline = setTimeout(() => asked.abort(), timings.openTimeoutMs)
    const reached = fetch(`${key}${HEALTH_PATH}`, {signal: asked.signal})
      .then((response) => response.json())
      .then((body: unknown) => EngineHealthSchema.safeParse(body).success)
      .catch(() => false)
    void reached.then((answered) => {
      clearTimeout(deadline)
      if (health.asked !== asked) return
      health.asked = undefined
      store.dispatch(answered ? {type: 'health-answered', attempt} : {type: 'health-unanswered', attempt})
    })
  }

  function perform(effect: ConnectionEffect): void {
    if (effect.type === 'schedule-retry') {
      clearTimeout(timers.retry)
      timers.retry = setTimeout(() => store.dispatch({type: 'retry-due', attempt: effect.attempt}), effect.delayMs)
      return
    }
    if (effect.type === 'schedule-uptime') {
      clearTimeout(timers.uptime)
      timers.uptime = setTimeout(() => store.dispatch({type: 'uptime-reached', attempt: effect.attempt}), MIN_UPTIME_MS)
      return
    }
    if (effect.type === 'check-health') return checkHealth(effect.attempt)
    if (effect.type === 'open-socket') {
      void openSocket(effect.attempt).catch(() =>
        store.dispatch({type: 'socket-closed', attempt: effect.attempt, code: ABNORMAL_CLOSE_CODE}),
      )
      return
    }
    if (effect.type === 'close-socket') return closeAttempt()
    if (effect.type === 'close-peer') return releaseAttempt()
    if (effect.type === 'send-trust-frame') return sendTrustFrame(effect.token)
    if (effect.type === 'ask-trust') {
      void trust.requestTrust()
      return
    }
    if (effect.type === 'check-stored-token') {
      void trust.requestTrust({storedOnly: true})
      return
    }
    if (effect.type === 'store-token') return storeToken(key, effect.token)
    if (effect.type === 'forget-token') return forgetToken(key, effect.token)
  }

  const send: StandardLinkTransport<RpcClientContext>['send'] = (request, path, options) => {
    const attempt = held.attempt
    if (attempt === undefined) throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
    return attempt.transport.send(request, path, options)
  }

  const link = makeEngineLink({
    store,
    timings,
    send,
    watchWhileOpen,
    lifetime: lifetime.signal,
    trust: () => trust,
    attempt: () => held.attempt?.released.signal,
  })

  const trust = makeEngineTrust({key, store, link, timings, tokenSource: setup.tokenSource})

  const stopStoredTokens = watchStoredTokens(key, () => store.dispatch({type: 'token-stored'}))
  store.dispatch(pageFocus(focusManager.isFocused()))
  const stopFocus = focusManager.subscribe((focused) => store.dispatch(pageFocus(focused)))
  if (setup.page !== undefined) store.dispatch({type: 'socket-needed'})

  const dispose = (): void => {
    if (lifetime.signal.aborted) return
    stopStoredTokens()
    stopFocus()
    store.dispatch({type: 'disposed'})
    clearTimeout(timers.retry)
    clearTimeout(timers.uptime)
    clearTimeout(idle.timer)
    lifetime.abort(engineUnreachable(CONNECTION_DISPOSED_MESSAGE))
  }

  return {
    link,
    fetchRoute: async (path, init) =>
      fetch(
        engineTarget(key, path, store.current().token ?? (await connectToken(setup.token, setup.tokenSource))),
        init,
      ),
    trust,
    reset: () => store.dispatch({type: 'reset-requested'}),
    subscribeReachability: store.onReachable,
    version: async () => (await fetch(`${key}${HEALTH_PATH}`)).headers.get(CONCIV_VERSION_HEADER),
    dispose,
  }
}
