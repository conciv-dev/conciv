import type {EngineRuntime} from './lib/logging.js'
import {Effect, Match} from 'effect'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {RPC_PREFIX, type RpcSocketGate} from '@conciv/serve/rpc'
import type {RpcShownPage} from '@conciv/types/rpc-types'
import type {Holder} from '@conciv/backend-app-api/core/tab'
import type {Showing, ShowPage} from '../core/tab/show-page.js'
import {AUTH_PROCEDURE_PATHS, connectToken, type ConnectionTrust, type EngineSocket} from './engine-login.js'

type Acquired =
  | {readonly state: 'acquiring'; readonly settled: Effect.Effect<Holder | null>}
  | {readonly state: 'held'; readonly holder: Holder}
  | {readonly state: 'failed'}

type Shown = {readonly tab: BrowserTab; readonly acquired: Acquired; readonly release: () => void}

type OpenSocket =
  | {
      readonly phase: 'open'
      readonly socket: EngineSocket
      readonly trusted: false
      readonly seen: BrowserTab | undefined
    }
  | {
      readonly phase: 'open'
      readonly socket: EngineSocket
      readonly trusted: true
      readonly hold: () => void
      readonly page: Shown | undefined
    }

type SocketGateState = {readonly phase: 'connecting'} | OpenSocket | {readonly phase: 'closed'}

type SocketGateEvent =
  | {readonly type: 'opened'; readonly socket: EngineSocket}
  | {readonly type: 'admitted'; readonly hold: () => void}
  | {readonly type: 'revoked'}
  | {readonly type: 'presented'; readonly tab: BrowserTab}
  | {readonly type: 'showing'; readonly tab: BrowserTab; readonly showing: Showing}
  | {readonly type: 'settled'; readonly tab: BrowserTab; readonly acquired: Acquired}
  | {readonly type: 'closed'}

type SocketGateEffect =
  | {readonly type: 'let-go'; readonly release: () => void}
  | {readonly type: 'show'; readonly tab: BrowserTab}

type SocketGateTransition = {readonly state: SocketGateState; readonly effects: readonly SocketGateEffect[]}

type SocketGateExposure = {
  readonly access: 'none' | 'auth' | 'all'
  readonly shown: RpcShownPage | null
  readonly unauthorized: BrowserTab | null
}

const socketGateStart: SocketGateState = {phase: 'connecting'}

function socketGateExposure(state: SocketGateState): SocketGateExposure {
  if (state.phase !== 'open') return {access: 'none', shown: null, unauthorized: null}
  if (!state.trusted) return {access: 'auth', shown: null, unauthorized: state.seen ?? null}
  const page = state.page
  const held = page !== undefined && page.acquired.state === 'held' ? page.acquired.holder : null
  return {
    access: 'all',
    shown: page === undefined || held === null ? null : {page: page.tab.id, holder: held},
    unauthorized: null,
  }
}

function letGoOfOpen(state: OpenSocket): readonly SocketGateEffect[] {
  if (!state.trusted) return []
  const page = state.page
  const shown: readonly SocketGateEffect[] = page === undefined ? [] : [{type: 'let-go', release: page.release}]
  return [{type: 'let-go', release: state.hold}, ...shown]
}

function admitted(state: OpenSocket, hold: () => void): SocketGateTransition {
  if (state.trusted) return {state: {...state, hold}, effects: [{type: 'let-go', release: state.hold}]}
  const seen = state.seen
  const trusted = {phase: 'open', socket: state.socket, trusted: true, hold, page: undefined} as const
  return {state: trusted, effects: seen === undefined ? [] : [{type: 'show', tab: seen}]}
}

function revoked(state: OpenSocket): SocketGateTransition {
  if (!state.trusted) return {state, effects: []}
  return {
    state: {phase: 'open', socket: state.socket, trusted: false, seen: state.page?.tab},
    effects: letGoOfOpen(state),
  }
}

function presented(state: OpenSocket, tab: BrowserTab): SocketGateTransition {
  if (!state.trusted) {
    if (state.seen !== undefined && state.seen.id !== tab.id) return {state, effects: []}
    return {state: {...state, seen: tab}, effects: []}
  }
  const page = state.page
  if (page === undefined) return {state, effects: [{type: 'show', tab}]}
  if (page.tab.id !== tab.id || page.acquired.state !== 'failed') return {state, effects: []}
  return {state: {...state, page: undefined}, effects: [{type: 'show', tab}]}
}

function showing(state: SocketGateState, event: {tab: BrowserTab; showing: Showing}): SocketGateTransition {
  if (state.phase !== 'open' || !state.trusted || state.page !== undefined)
    return {state, effects: [{type: 'let-go', release: event.showing.release}]}
  const acquired = {state: 'acquiring', settled: event.showing.settled} as const
  return {state: {...state, page: {tab: event.tab, acquired, release: event.showing.release}}, effects: []}
}

function settled(state: SocketGateState, event: {tab: BrowserTab; acquired: Acquired}): SocketGateTransition {
  if (state.phase !== 'open' || !state.trusted) return {state, effects: []}
  const page = state.page
  if (page === undefined || page.tab.id !== event.tab.id || page.acquired.state !== 'acquiring')
    return {state, effects: []}
  return {state: {...state, page: {...page, acquired: event.acquired}}, effects: []}
}

function transitionSocketGate(state: SocketGateState, event: SocketGateEvent): SocketGateTransition {
  return Match.value(event).pipe(
    Match.discriminatorsExhaustive('type')({
      opened: (open): SocketGateTransition =>
        state.phase === 'connecting'
          ? {state: {phase: 'open', socket: open.socket, trusted: false, seen: undefined}, effects: []}
          : {state, effects: []},
      admitted: (admit): SocketGateTransition =>
        state.phase === 'open'
          ? admitted(state, admit.hold)
          : {state, effects: [{type: 'let-go', release: admit.hold}]},
      revoked: (): SocketGateTransition => (state.phase === 'open' ? revoked(state) : {state, effects: []}),
      presented: (present): SocketGateTransition =>
        state.phase === 'open' ? presented(state, present.tab) : {state, effects: []},
      showing: (page): SocketGateTransition => showing(state, page),
      settled: (page): SocketGateTransition => settled(state, page),
      closed: (): SocketGateTransition =>
        state.phase === 'open'
          ? {state: {phase: 'closed'}, effects: letGoOfOpen(state)}
          : {state: {phase: 'closed'}, effects: []},
    }),
  )
}

function isAuthProcedure(path: readonly string[]): boolean {
  return AUTH_PROCEDURE_PATHS.includes(`${RPC_PREFIX}/${path.join('/')}`)
}

export function rpcSocketGate(
  trust: ConnectionTrust,
  socket: {readonly connectUrl: string; readonly show: ShowPage; readonly runtime: EngineRuntime},
): RpcSocketGate {
  const offered = connectToken(socket.connectUrl)
  const held: {state: SocketGateState; unwatch: () => void} = {state: socketGateStart, unwatch: () => {}}
  const exposed = (): SocketGateExposure => socketGateExposure(held.state)
  const apply = (event: SocketGateEvent): void => {
    const next = transitionSocketGate(held.state, event)
    held.state = next.state
    next.effects.forEach((effect) =>
      Match.value(effect).pipe(
        Match.discriminatorsExhaustive('type')({
          'let-go': (going) => going.release(),
          show: (wanted) => {
            const handle = socket.show(wanted.tab, (holder) =>
              apply({
                type: 'settled',
                tab: wanted.tab,
                acquired: holder === null ? {state: 'failed'} : {state: 'held', holder},
              }),
            )
            apply({type: 'showing', tab: wanted.tab, showing: handle})
          },
        }),
      ),
    )
  }
  const admit = (token: string): boolean => {
    const current = held.state
    if (current.phase !== 'open') return false
    const hold = trust.trustConnection(current.socket, {token, revoked: () => apply({type: 'revoked'})})
    if (hold === null) return false
    apply({type: 'admitted', hold})
    return exposed().access === 'all'
  }
  const ready = Effect.gen(function* () {
    const waiting = held.state
    if (waiting.phase === 'open' && waiting.trusted && waiting.page?.acquired.state === 'acquiring')
      yield* waiting.page.acquired.settled
    return exposed().shown
  })
  return {
    trust: {
      allows: (path) => {
        const {access} = exposed()
        return access === 'all' || (access === 'auth' && isAuthProcedure(path))
      },
      admit,
      shown: () => exposed().shown,
      settled: Object.assign(() => socket.runtime.runInCurrentUnit(ready), {ready}),
    },
    engineCaller: trust.isEngine(offered),
    open: (opened) => {
      apply({type: 'opened', socket: opened})
      held.unwatch = trust.unauthorized.watch(() => exposed().unauthorized)
      if (offered !== undefined) admit(offered)
    },
    present: (frame) => {
      if (frame.token !== undefined) admit(frame.token)
      if (frame.page !== undefined) apply({type: 'presented', tab: frame.page})
    },
    close: () => {
      apply({type: 'closed'})
      held.unwatch()
      held.unwatch = () => {}
    },
  }
}
