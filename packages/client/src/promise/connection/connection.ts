import {z} from 'zod'
import type {Log} from 'evlog'
import type {ClientLink} from '@orpc/client'
import {focusManager} from '@tanstack/query-core'
import {SOCKET_TRUST_FRAME} from '@conciv/protocol'
import {engineTarget, type RouteFetch} from '../route.js'
import {CONCIV_VERSION_HEADER} from '@conciv/types/rpc-types'
import type {StandardLinkTransport} from '@orpc/client/standard'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {type WebSocketLike, WebSocketLinkTransport} from '@orpc/client/websocket'
import {isEventIterator, makeEngineLink, type RpcClientContext, withSignal} from './link.js'
import {createTrustState, type EngineTrust, makeEngineTrust, makeTrustStore, type TrustEffect} from './trust.js'
import {
  CONNECTION_CLOSED_MESSAGE,
  CONNECTION_DISPOSED_MESSAGE,
  engineUnreachable,
  reportFault,
  SOCKET_NOT_OPEN_MESSAGE,
} from './unreachable.js'
import {
  connectToken,
  type EngineTokenSource,
  forgetToken,
  normalizeApiBase,
  readStoredToken,
  rpcSocketUrl,
  storeToken,
  watchStoredTokens,
} from './token.js'
import {
  ABNORMAL_SOCKET_CLOSE_CODE,
  defaultEngineConnectionTimings,
  type EngineConnectionTimings,
  GOING_AWAY_SOCKET_CLOSE_CODE,
  MIN_UPTIME_MS,
  NORMAL_SOCKET_CLOSE_CODE,
  reconnectDelay,
  REVOKED_SOCKET_CLOSE_CODE,
} from './timings.js'

export type PageSource = () => BrowserTab | undefined

export type ReachabilityListener = (reachable: boolean) => void

export type EngineConnectionSetup = {
  readonly timings?: EngineConnectionTimings
  readonly token?: string
  readonly tokenSource?: EngineTokenSource
  readonly page?: PageSource
  readonly log?: Log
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

export type BrowserEngineConnectionOptions = Omit<EngineConnectionSetup, 'timings'> & {
  readonly timings?: Partial<EngineConnectionTimings>
}

const WEBSOCKET_OPEN = 1
const HEALTH_PATH = '/health'

const EngineHealthSchema = z.object({ok: z.literal(true)})

type Attempt = {
  readonly socket: WebSocket
  readonly frames: WebSocketLike
  readonly transport: WebSocketLinkTransport<RpcClientContext>
  readonly released: AbortController
}

type Outcome = {readonly code: number; readonly openedFor: number}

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

function makeEngineConnection(key: string, setup: EngineConnectionSetup = {}): BrowserEngineConnection {
  const log = setup.log
  const timings = setup.timings ?? defaultEngineConnectionTimings
  const lifetime = new AbortController()
  const changes = new Set<() => void>()
  const reachabilityListeners = new Set<ReachabilityListener>()

  let live: Attempt | undefined
  let generation = 0
  let started = -1
  let running: Promise<void> | undefined
  let visible = true
  let watchers = 0
  let watchdog: ReturnType<typeof setTimeout> | undefined
  let lastRetries = 0
  let reachable: boolean | undefined

  function superseded(active: number): boolean {
    return lifetime.signal.aborted || generation !== active
  }

  function announce(): void {
    for (const settle of changes) settle()
  }

  function untilChanged(signal: AbortSignal | undefined, timeoutMs: number | undefined): Promise<void> {
    return new Promise((resolve) => {
      const settle = (): void => {
        changes.delete(settle)
        clearTimeout(timer)
        signal?.removeEventListener('abort', settle)
        resolve()
      }
      const timer = timeoutMs === undefined ? undefined : setTimeout(settle, timeoutMs)
      changes.add(settle)
      signal?.addEventListener('abort', settle, {once: true})
    })
  }

  function publishReachable(next: boolean): void {
    if (reachable === next) return
    reachable = next
    for (const listener of reachabilityListeners) {
      try {
        listener(next)
      } catch (error) {
        reportFault(log, {message: '[conciv] a connection listener failed', action: 'engine', cause: error})
      }
    }
  }

  function rearmWatchdog(): void {
    clearTimeout(watchdog)
    watchdog = undefined
    if (watchers < 1 || live === undefined) return
    watchdog = setTimeout(() => live?.socket.close(NORMAL_SOCKET_CLOSE_CODE), timings.idleTimeoutMs)
  }

  const watchWhileOpen = async (call: () => Promise<unknown>): Promise<unknown> => {
    watchers += 1
    rearmWatchdog()
    const watched = {released: false}
    const release = (): void => {
      if (watched.released) return
      watched.released = true
      watchers -= 1
      rearmWatchdog()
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

  function readPage(): BrowserTab | undefined {
    try {
      return setup.page?.()
    } catch (error) {
      reportFault(log, {
        message: '[conciv] the page could not be read for the trust frame',
        action: 'engine',
        cause: error,
      })
      return undefined
    }
  }

  function sendTrustFrame(held: Attempt, token: string | undefined): void {
    try {
      held.frames.send(JSON.stringify({type: SOCKET_TRUST_FRAME, token, page: readPage()}))
    } catch (error) {
      reportFault(log, {message: '[conciv] the trust frame could not be sent', action: 'engine', cause: error})
    }
  }

  async function healthy(): Promise<boolean> {
    const asked = AbortSignal.any([lifetime.signal, AbortSignal.timeout(timings.openTimeoutMs)])
    try {
      const body: unknown = await (await fetch(`${key}${HEALTH_PATH}`, {signal: asked})).json()
      return EngineHealthSchema.safeParse(body).success
    } catch {
      return false
    }
  }

  async function attempt(active: number): Promise<Outcome> {
    const dropped: Outcome = {code: NORMAL_SOCKET_CLOSE_CODE, openedFor: 0}
    const token = await connectToken(setup.token, setup.tokenSource, log)
    if (superseded(active)) return dropped
    publishReachable(false)
    const socket = new WebSocket(rpcSocketUrl(key, token))
    const frames = guardedSocket(socket)
    const opened = Promise.withResolvers<boolean>()
    const gone = Promise.withResolvers<number>()
    const onOpen = (): void => opened.resolve(true)
    const onMessage = (): void => rearmWatchdog()
    const onClose = (event: CloseEvent): void => {
      opened.resolve(false)
      gone.resolve(event.code)
    }
    const onError = (): void => {
      opened.resolve(false)
      gone.resolve(ABNORMAL_SOCKET_CLOSE_CODE)
    }
    const opening = setTimeout(() => {
      socket.close(NORMAL_SOCKET_CLOSE_CODE)
      onError()
    }, timings.openTimeoutMs)
    socket.addEventListener('open', onOpen)
    socket.addEventListener('message', onMessage)
    socket.addEventListener('close', onClose)
    socket.addEventListener('error', onError)
    let held: Attempt | undefined
    try {
      if (!(await opened.promise)) return {code: await gone.promise, openedFor: 0}
      clearTimeout(opening)
      if (superseded(active)) return {code: NORMAL_SOCKET_CLOSE_CODE, openedFor: 0}
      const openedAt = Date.now()
      held = {
        socket,
        frames,
        transport: new WebSocketLinkTransport<RpcClientContext>({connect: () => frames}),
        released: new AbortController(),
      }
      live = held
      sendTrustFrame(held, store.current().token)
      publishReachable(true)
      rearmWatchdog()
      announce()
      if (store.current().trust === 'unreachable') store.perform({type: 'ask-trust'})
      return {code: await gone.promise, openedFor: Date.now() - openedAt}
    } finally {
      clearTimeout(opening)
      socket.removeEventListener('open', onOpen)
      socket.removeEventListener('message', onMessage)
      socket.removeEventListener('close', onClose)
      socket.removeEventListener('error', onError)
      held?.released.abort(engineUnreachable(CONNECTION_CLOSED_MESSAGE))
      if (live === held) live = undefined
      rearmWatchdog()
      socket.close(NORMAL_SOCKET_CLOSE_CODE)
      publishReachable(false)
      announce()
    }
  }

  async function reconnect(active: number, retries: number): Promise<Outcome> {
    await untilChanged(lifetime.signal, reconnectDelay(retries, timings))
    if (superseded(active) || !visible) return {code: NORMAL_SOCKET_CLOSE_CODE, openedFor: 0}
    if (!(await healthy())) return {code: ABNORMAL_SOCKET_CLOSE_CODE, openedFor: 0}
    return attempt(active)
  }

  function continues(outcome: Outcome): boolean {
    if (outcome.code === REVOKED_SOCKET_CLOSE_CODE) {
      store.dispatch({type: 'revoked'})
      return false
    }
    return outcome.code !== GOING_AWAY_SOCKET_CLOSE_CODE
  }

  async function run(active: number, from: number): Promise<number> {
    let retries = from
    for (;;) {
      if (superseded(active)) return retries
      if (!visible) {
        await untilChanged(lifetime.signal, undefined)
        continue
      }
      const outcome = retries === 0 ? await attempt(active) : await reconnect(active, retries)
      if (superseded(active)) return retries
      retries = outcome.openedFor >= MIN_UPTIME_MS ? 1 : retries + 1
      if (!continues(outcome)) return retries
    }
  }

  async function runAfter(active: number, previous: Promise<void> | undefined, from: number): Promise<void> {
    if (previous !== undefined) await previous
    if (superseded(active)) return
    lastRetries = await run(active, from)
  }

  function begin(): void {
    if (lifetime.signal.aborted) return
    if (running !== undefined && started === generation) return
    const resumed = started === generation
    const active = generation
    started = active
    const loop = runAfter(active, running, resumed ? lastRetries : 0).finally(() => {
      if (running === loop) running = undefined
      announce()
    })
    running = loop
  }

  function supersede(): void {
    generation += 1
    live?.socket.close(NORMAL_SOCKET_CLOSE_CODE)
    announce()
  }

  async function liveAttempt(signal: AbortSignal | undefined): Promise<Attempt> {
    const deadline = Date.now() + timings.callDeadlineMs
    for (;;) {
      begin()
      if (live !== undefined) return live
      if (lifetime.signal.aborted) throw engineUnreachable(CONNECTION_DISPOSED_MESSAGE)
      signal?.throwIfAborted()
      const remaining = deadline - Date.now()
      if (remaining <= 0) throw engineUnreachable(SOCKET_NOT_OPEN_MESSAGE)
      await untilChanged(signal, remaining)
    }
  }

  async function reopened(signal: AbortSignal | undefined): Promise<void> {
    for (;;) {
      begin()
      if (live !== undefined || lifetime.signal.aborted || signal?.aborted === true) return
      await untilChanged(signal, undefined)
    }
  }

  const send: StandardLinkTransport<RpcClientContext>['send'] = async (request, path, options) => {
    const held = await liveAttempt(request.signal)
    const signal = withSignal(request.signal, held.released.signal)
    return held.transport.send({...request, signal}, path, options)
  }

  const carry = (effect: Exclude<TrustEffect, {type: 'status'}>): void => {
    if (effect.type === 'store-token') return storeToken(key, effect.token, log)
    if (effect.type === 'forget-token') return forgetToken(key, effect.token, log)
    if (effect.type === 'check-stored-token') {
      void trust.requestTrust({storedOnly: true})
      return
    }
    void trust.requestTrust()
  }

  const store = makeTrustStore(createTrustState(readStoredToken(key, log)), carry, log)

  const link = makeEngineLink({
    timings,
    send,
    reopened,
    watchWhileOpen,
    lifetime: lifetime.signal,
    trust: () => trust,
    token: () => store.current().token,
    refused: (token) => store.dispatch({type: 'unauthorized', token}),
    ended: () => live?.socket.close(NORMAL_SOCKET_CLOSE_CODE),
  })

  const trust = makeEngineTrust({key, store, link, timings, tokenSource: setup.tokenSource, log})

  lifetime.signal.addEventListener('abort', announce, {once: true})
  const stopStoredTokens = watchStoredTokens(key, () => store.dispatch({type: 'token-stored'}))
  visible = focusManager.isFocused()
  const stopFocus = focusManager.subscribe((focused) => {
    if (focused === visible) return
    visible = focused
    if (!focused) {
      live?.socket.close(NORMAL_SOCKET_CLOSE_CODE)
      announce()
      return
    }
    supersede()
    begin()
  })
  if (setup.page !== undefined) begin()

  const dispose = (): void => {
    if (lifetime.signal.aborted) return
    stopStoredTokens()
    stopFocus()
    store.dispatch({type: 'gone'})
    clearTimeout(watchdog)
    live?.socket.close(NORMAL_SOCKET_CLOSE_CODE)
    lifetime.abort(engineUnreachable(CONNECTION_DISPOSED_MESSAGE))
  }

  return {
    link,
    fetchRoute: async (path, init) =>
      fetch(
        engineTarget(key, path, store.current().token ?? (await connectToken(setup.token, setup.tokenSource, log))),
        init,
      ),
    trust,
    reset: () => {
      supersede()
      begin()
    },
    subscribeReachability: (listener) => {
      reachabilityListeners.add(listener)
      if (reachable !== undefined) listener(reachable)
      return () => reachabilityListeners.delete(listener)
    },
    version: async () => (await fetch(`${key}${HEALTH_PATH}`)).headers.get(CONCIV_VERSION_HEADER),
    dispose,
  }
}

export function makeBrowserEngineConnection(
  apiBase: string,
  options: BrowserEngineConnectionOptions = {},
): BrowserEngineConnection {
  return makeEngineConnection(normalizeApiBase(apiBase), {
    ...options,
    timings: {...defaultEngineConnectionTimings, ...options.timings},
  })
}
