import {Match} from 'effect'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {RPC_PREFIX, type RpcSocketGate} from '@conciv/serve/rpc'
import type {RpcShownPage} from '@conciv/types/rpc-types'
import type {Showing, ShowPage} from '../core/tab/show-page.js'
import {AUTH_PROCEDURE_PATHS, connectToken, type ConnectionTrust, type EngineSocket} from './engine-login.js'

type Hold = {readonly trusted: false} | {readonly trusted: true; readonly release: () => void}

type Page =
  | {readonly shows: 'nothing'}
  | {readonly shows: 'unauthorized'; readonly tab: BrowserTab}
  | {readonly shows: 'page'; readonly tab: BrowserTab; readonly showing: Showing}

type OpenSocket = {
  readonly phase: 'open'
  readonly socket: EngineSocket
  readonly hold: Hold
  readonly page: Page
}

type SocketGateState = {readonly phase: 'connecting'} | OpenSocket | {readonly phase: 'closed'}

type SocketGateEvent =
  | {readonly type: 'opened'; readonly socket: EngineSocket}
  | {readonly type: 'admitted'; readonly release: () => void}
  | {readonly type: 'presented'; readonly tab: BrowserTab}
  | {readonly type: 'shown'; readonly tab: BrowserTab; readonly showing: Showing}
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
  const page = state.page
  return {
    access: state.hold.trusted ? 'all' : 'auth',
    shown: page.shows === 'page' ? {page: page.tab.id, holder: page.showing.holder()} : null,
    unauthorized: page.shows === 'unauthorized' ? page.tab : null,
  }
}

function letGoOfPage(page: Page): readonly SocketGateEffect[] {
  return page.shows === 'page' ? [{type: 'let-go', release: page.showing.release}] : []
}

function letGoOfHold(hold: Hold): readonly SocketGateEffect[] {
  return hold.trusted ? [{type: 'let-go', release: hold.release}] : []
}

function admitted(state: OpenSocket, release: () => void): SocketGateTransition {
  const hold = {trusted: true, release} as const
  const held = letGoOfHold(state.hold)
  if (state.page.shows !== 'unauthorized') return {state: {...state, hold}, effects: held}
  return {state: {...state, hold, page: {shows: 'nothing'}}, effects: [...held, {type: 'show', tab: state.page.tab}]}
}

function presented(state: OpenSocket, tab: BrowserTab): SocketGateTransition {
  if (state.page.shows !== 'nothing' && state.page.tab.id === tab.id) return {state, effects: []}
  const held = letGoOfPage(state.page)
  if (!state.hold.trusted) return {state: {...state, page: {shows: 'unauthorized', tab}}, effects: held}
  return {state: {...state, page: {shows: 'nothing'}}, effects: [...held, {type: 'show', tab}]}
}

function closed(state: SocketGateState): SocketGateTransition {
  if (state.phase !== 'open') return {state: {phase: 'closed'}, effects: []}
  return {state: {phase: 'closed'}, effects: [...letGoOfPage(state.page), ...letGoOfHold(state.hold)]}
}

function transitionSocketGate(state: SocketGateState, event: SocketGateEvent): SocketGateTransition {
  return Match.value(event).pipe(
    Match.discriminatorsExhaustive('type')({
      opened: (open): SocketGateTransition =>
        state.phase === 'connecting'
          ? {state: {phase: 'open', socket: open.socket, hold: {trusted: false}, page: {shows: 'nothing'}}, effects: []}
          : {state, effects: []},
      admitted: (admit): SocketGateTransition =>
        state.phase === 'open'
          ? admitted(state, admit.release)
          : {state, effects: [{type: 'let-go', release: admit.release}]},
      presented: (present): SocketGateTransition =>
        state.phase === 'open' ? presented(state, present.tab) : {state, effects: []},
      shown: (page): SocketGateTransition =>
        state.phase === 'open'
          ? {state: {...state, page: {shows: 'page', tab: page.tab, showing: page.showing}}, effects: []}
          : {state, effects: [{type: 'let-go', release: page.showing.release}]},
      closed: (): SocketGateTransition => closed(state),
    }),
  )
}

function isAuthProcedure(path: readonly string[]): boolean {
  return AUTH_PROCEDURE_PATHS.includes(`${RPC_PREFIX}/${path.join('/')}`)
}

export function rpcSocketGate(
  trust: ConnectionTrust,
  socket: {readonly connectUrl: string; readonly show: ShowPage},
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
          show: (showing) => apply({type: 'shown', tab: showing.tab, showing: socket.show(showing.tab)}),
        }),
      ),
    )
  }
  const admit = (token: string): boolean => {
    const current = held.state
    if (current.phase !== 'open') return false
    const release = trust.trustConnection(current.socket, token)
    if (release === null) return false
    apply({type: 'admitted', release})
    return exposed().access === 'all'
  }
  return {
    trust: {
      allows: (path) => {
        const {access} = exposed()
        return access === 'all' || (access === 'auth' && isAuthProcedure(path))
      },
      admit,
      shown: () => exposed().shown,
    },
    engineCaller: trust.isEngine(offered),
    open: (opened) => {
      apply({type: 'opened', socket: opened})
      held.unwatch = trust.unauthorized.watch(() => exposed().unauthorized)
      if (offered !== '') admit(offered)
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
