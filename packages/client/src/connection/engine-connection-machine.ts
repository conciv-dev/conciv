import {ORPCError} from '@orpc/client'
import {engineErrors} from '@conciv/errors'
import {contractCode} from '@conciv/protocol'
import type {RetryLinkPluginAttemptOptions, RetryLinkPluginContext} from '@orpc/client/plugins'

export type TrustStatus = 'checking' | 'trusted' | 'untrusted' | 'revoked' | 'unreachable'

export type SocketPhase = 'closed' | 'waiting' | 'probing' | 'connecting' | 'open' | 'disposed'

export type EngineConnectionTimings = {
  readonly reconnectMinDelayMs: number
  readonly reconnectMaxDelayMs: number
  readonly reconnectDelayGrowth: number
  readonly openTimeoutMs: number
  readonly callDeadlineMs: number
  readonly connectionLossRetryDelayMs: number
  readonly engineErrorRetryMaxDelayMs: number
  readonly authTimeoutMs: number
  readonly offlineGraceMs: number
  readonly idleTimeoutMs: number
}

export const defaultEngineConnectionTimings: EngineConnectionTimings = {
  reconnectMinDelayMs: 250,
  reconnectMaxDelayMs: 2000,
  reconnectDelayGrowth: 1.3,
  openTimeoutMs: 5_000,
  callDeadlineMs: 3000,
  connectionLossRetryDelayMs: 250,
  engineErrorRetryMaxDelayMs: 10_000,
  authTimeoutMs: 3000,
  offlineGraceMs: 1000,
  idleTimeoutMs: 45_000,
}

export type ConnectionState = {
  readonly socket: SocketPhase
  readonly attempt: number
  readonly retries: number
  readonly healthFirst: boolean
  readonly trust: TrustStatus
  readonly token: string | undefined
  readonly timings: EngineConnectionTimings
}

export type ConnectionSignal =
  | {readonly type: 'reachable'; readonly reachable: boolean}
  | {readonly type: 'status'; readonly status: TrustStatus; readonly previous: TrustStatus}

export type ConnectionEvent =
  | {readonly type: 'socket-needed'}
  | {readonly type: 'reset-requested'}
  | {readonly type: 'stalled'}
  | {readonly type: 'stream-ended'}
  | {readonly type: 'retry-due'; readonly attempt: number}
  | {readonly type: 'health-answered'; readonly attempt: number}
  | {readonly type: 'health-unanswered'; readonly attempt: number}
  | {readonly type: 'socket-opened'; readonly attempt: number}
  | {readonly type: 'socket-closed'; readonly attempt: number; readonly code: number}
  | {readonly type: 'uptime-reached'; readonly attempt: number}
  | {readonly type: 'trusted'; readonly token: string | undefined}
  | {readonly type: 'trust-refused'; readonly token: string | undefined}
  | {readonly type: 'trust-unanswered'}
  | {readonly type: 'unauthorized'; readonly token: string | undefined}
  | {readonly type: 'token-stored'}
  | {readonly type: 'disposed'}

export type ConnectionEffect =
  | {readonly type: 'schedule-retry'; readonly attempt: number; readonly delayMs: number}
  | {readonly type: 'check-health'; readonly attempt: number}
  | {readonly type: 'open-socket'; readonly attempt: number}
  | {readonly type: 'close-socket'}
  | {readonly type: 'send-trust-frame'; readonly token: string | undefined}
  | {readonly type: 'schedule-uptime'; readonly attempt: number}
  | {readonly type: 'publish'; readonly signal: ConnectionSignal}
  | {readonly type: 'ask-trust'}
  | {readonly type: 'check-stored-token'}
  | {readonly type: 'store-token'; readonly token: string}
  | {readonly type: 'forget-token'; readonly token: string}

export type ConnectionTransition = {readonly state: ConnectionState; readonly effects: readonly ConnectionEffect[]}

export const REVOKED_SOCKET_CLOSE_CODE = 1008
const GOING_AWAY_SOCKET_CLOSE_CODE = 1001

type RetryAttempt = RetryLinkPluginAttemptOptions<RetryLinkPluginContext>

export function unauthorized(error: unknown): boolean {
  return error instanceof ORPCError && error.code === contractCode(engineErrors.UNAUTHORIZED)
}

export function retriable(options: RetryAttempt): boolean {
  return options.signal?.aborted !== true && !(options.error instanceof ORPCError)
}

export function callRetryDelayMs(options: RetryAttempt, timings: EngineConnectionTimings): number {
  return options.error instanceof ORPCError && !unauthorized(options.error)
    ? Math.min(timings.connectionLossRetryDelayMs * 2 ** (options.attempt - 1), timings.engineErrorRetryMaxDelayMs)
    : timings.connectionLossRetryDelayMs
}

export function reachability(state: ConnectionState): boolean | undefined {
  return state.attempt > 0 ? state.socket === 'open' : undefined
}

export function reconnectDelay(retries: number, timings: EngineConnectionTimings): number {
  if (retries <= 0) return 0
  return Math.min(
    timings.reconnectMaxDelayMs,
    timings.reconnectMinDelayMs * timings.reconnectDelayGrowth ** (retries - 1),
  )
}

export function createConnectionState(
  token: string | undefined,
  timings: EngineConnectionTimings = defaultEngineConnectionTimings,
): ConnectionState {
  return {socket: 'closed', attempt: 0, retries: -1, healthFirst: false, trust: 'checking', token, timings}
}

function unchanged(state: ConnectionState): ConnectionTransition {
  return {state, effects: []}
}

function withTrust(state: ConnectionState, trust: TrustStatus): ConnectionTransition {
  if (state.trust === trust) return unchanged(state)
  return {
    state: {...state, trust},
    effects: [{type: 'publish', signal: {type: 'status', status: trust, previous: state.trust}}],
  }
}

function refusedStatus(token: string | undefined): TrustStatus {
  return token === undefined || token === '' ? 'untrusted' : 'revoked'
}

function connect(state: ConnectionState): ConnectionTransition {
  const retries = state.retries + 1
  const attempt = state.attempt + 1
  return {
    state: {...state, socket: 'waiting', attempt, retries},
    effects: [{type: 'schedule-retry', attempt, delayMs: reconnectDelay(retries, state.timings)}],
  }
}

function reconnect(state: ConnectionState): ConnectionTransition {
  return connect({...state, retries: -1})
}

function dropAndReconnect(state: ConnectionState): ConnectionTransition {
  const next = reconnect(state)
  return {
    state: next.state,
    effects: [
      {type: 'close-socket'},
      ...next.effects,
      {type: 'publish', signal: {type: 'reachable', reachable: false}},
    ],
  }
}

function stalled(state: ConnectionState): ConnectionTransition {
  return state.socket === 'open' ? dropAndReconnect({...state, healthFirst: true}) : unchanged(state)
}

function streamEnded(state: ConnectionState): ConnectionTransition {
  if (state.socket !== 'open') return unchanged(state)
  const next = connect({...state, healthFirst: true})
  return {
    state: next.state,
    effects: [
      {type: 'close-socket'},
      ...next.effects,
      {type: 'publish', signal: {type: 'reachable', reachable: false}},
    ],
  }
}

function distrust(state: ConnectionState, refused: string | undefined): ConnectionTransition {
  if (state.trust === 'checking' || refused !== state.token) return unchanged(state)
  if (refused === undefined && state.trust === 'revoked') return unchanged(state)
  const next = withTrust({...state, token: undefined}, refusedStatus(refused))
  const forget: ConnectionEffect[] = state.token === undefined ? [] : [{type: 'forget-token', token: state.token}]
  return {state: next.state, effects: [...forget, ...next.effects]}
}

function refuse(state: ConnectionState, token: string | undefined): ConnectionTransition {
  if (state.trust === 'trusted' && state.token !== token) return unchanged(state)
  const next = withTrust({...state, token: state.token === token ? undefined : state.token}, refusedStatus(token))
  const forget: ConnectionEffect[] = token === undefined ? [] : [{type: 'forget-token', token}]
  return {state: next.state, effects: [...forget, ...next.effects]}
}

function trustWith(state: ConnectionState, token: string | undefined): ConnectionTransition {
  const next = withTrust({...state, token}, 'trusted')
  const store: ConnectionEffect[] = token === undefined ? [] : [{type: 'store-token', token}]
  return {state: next.state, effects: [...store, ...next.effects]}
}

function socketOpened(state: ConnectionState, attempt: number): ConnectionTransition {
  if (!current(state, attempt, 'connecting')) return unchanged(state)
  const ask: ConnectionEffect[] = state.trust === 'unreachable' ? [{type: 'ask-trust'}] : []
  return {
    state: {...state, socket: 'open', healthFirst: false},
    effects: [
      {type: 'send-trust-frame', token: state.token},
      {type: 'schedule-uptime', attempt: state.attempt},
      {type: 'publish', signal: {type: 'reachable', reachable: true}},
      ...ask,
    ],
  }
}

function socketClosed(state: ConnectionState, attempt: number, code: number): ConnectionTransition {
  if (!current(state, attempt, 'connecting', 'open')) return unchanged(state)
  if (code === REVOKED_SOCKET_CLOSE_CODE) {
    return distrust({...state, socket: 'closed', healthFirst: true}, state.token)
  }
  const next = connect({...state, healthFirst: true})
  const retry = code === GOING_AWAY_SOCKET_CLOSE_CODE ? [] : next.effects
  return {
    state: next.state,
    effects: [...retry, {type: 'publish', signal: {type: 'reachable', reachable: false}}],
  }
}

function stopProbeAndReconnect(state: ConnectionState): ConnectionTransition {
  const next = reconnect(state)
  return {state: next.state, effects: [{type: 'close-socket'}, ...next.effects]}
}

function resetSocket(state: ConnectionState): ConnectionTransition {
  if (state.socket === 'waiting') return reconnect(state)
  if (state.socket === 'probing') return stopProbeAndReconnect(state)
  if (state.socket === 'connecting') return dropAndReconnect(state)
  return unchanged(state)
}

function current(state: ConnectionState, attempt: number, ...phases: SocketPhase[]): boolean {
  return state.attempt === attempt && phases.includes(state.socket)
}

function openSocket(state: ConnectionState, attempt: number): ConnectionTransition {
  return {state: {...state, socket: 'connecting'}, effects: [{type: 'open-socket', attempt}]}
}

function retryDue(state: ConnectionState, attempt: number): ConnectionTransition {
  if (!current(state, attempt, 'waiting')) return unchanged(state)
  if (state.healthFirst) return {state: {...state, socket: 'probing'}, effects: [{type: 'check-health', attempt}]}
  return openSocket(state, attempt)
}

function checkStoredToken(state: ConnectionState): ConnectionTransition {
  if (state.trust === 'trusted') return unchanged(state)
  return {state, effects: [{type: 'check-stored-token'}]}
}

function dispose(state: ConnectionState): ConnectionTransition {
  const gone = withTrust(state, 'unreachable')
  return {
    state: {...gone.state, socket: 'disposed'},
    effects: [...gone.effects, {type: 'close-socket'}],
  }
}

function uptimeReached(state: ConnectionState, attempt: number): ConnectionTransition {
  return unchanged(current(state, attempt, 'open') ? {...state, retries: 0} : state)
}

function transitionAttempt(
  state: ConnectionState,
  event: Extract<ConnectionEvent, {attempt: number}>,
): ConnectionTransition {
  switch (event.type) {
    case 'retry-due':
      return retryDue(state, event.attempt)
    case 'health-answered':
      return current(state, event.attempt, 'probing') ? openSocket(state, event.attempt) : unchanged(state)
    case 'health-unanswered':
      return current(state, event.attempt, 'probing') ? connect(state) : unchanged(state)
    case 'socket-opened':
      return socketOpened(state, event.attempt)
    case 'socket-closed':
      return socketClosed(state, event.attempt, event.code)
    case 'uptime-reached':
      return uptimeReached(state, event.attempt)
  }
}

type TrustEvent = Extract<
  ConnectionEvent,
  {type: 'trusted' | 'trust-refused' | 'unauthorized' | 'trust-unanswered' | 'token-stored'}
>

function transitionTrust(state: ConnectionState, event: TrustEvent): ConnectionTransition {
  switch (event.type) {
    case 'trusted':
      return trustWith(state, event.token)
    case 'trust-refused':
      return refuse(state, event.token)
    case 'unauthorized':
      return distrust(state, event.token)
    case 'trust-unanswered':
      return state.trust === 'checking' ? withTrust(state, 'unreachable') : unchanged(state)
    case 'token-stored':
      return checkStoredToken(state)
  }
}

export function transitionConnection(state: ConnectionState, event: ConnectionEvent): ConnectionTransition {
  if (state.socket === 'disposed') return unchanged(state)
  if ('attempt' in event) return transitionAttempt(state, event)
  switch (event.type) {
    case 'socket-needed':
      return state.socket === 'closed' ? reconnect(state) : unchanged(state)
    case 'reset-requested':
      return resetSocket(state)
    case 'stalled':
      return stalled(state)
    case 'stream-ended':
      return streamEnded(state)
    case 'disposed':
      return dispose(state)
  }
  return transitionTrust(state, event)
}

export type PageEvent = ConnectionEvent | {readonly type: 'page-hidden'} | {readonly type: 'page-visible'}

type PageConnection = {readonly connection: ConnectionState; readonly visible: boolean}

type PageTransition = {readonly state: PageConnection; readonly effects: readonly ConnectionEffect[]}

function onPage(page: PageConnection, transition: ConnectionTransition): PageTransition {
  const {visible} = page
  const reachable = reachability(transition.state)
  const effects = transition.effects.filter((effect) => {
    if (effect.type === 'schedule-retry') return visible
    return effect.type !== 'publish' || effect.signal.type !== 'reachable'
  })
  if (reachable !== undefined && reachable !== reachability(page.connection))
    effects.push({type: 'publish', signal: {type: 'reachable', reachable}})
  return {state: {connection: transition.state, visible}, effects}
}

export function transitionPage(state: PageConnection, event: PageEvent): PageTransition {
  if (event.type === 'page-visible' && state.visible) return {state, effects: []}
  if (event.type === 'page-visible' || event.type === 'page-hidden')
    return onPage(
      {...state, visible: event.type === 'page-visible'},
      transitionConnection(state.connection, {type: 'reset-requested'}),
    )
  if (event.type === 'retry-due' && !state.visible) return {state, effects: []}
  return onPage(state, transitionConnection(state.connection, event))
}
