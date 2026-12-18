import {Match} from 'effect'
import {RPC_PREFIX, type RpcSocketGate} from '@conciv/serve/rpc'
import type {ShowPage} from '../core/tab/show-page.js'
import {AUTH_PROCEDURE_PATHS, connectToken, type ConnectionTrust} from './engine-login.js'
import {
  socketGateExposure,
  socketGateStart,
  transitionSocketGate,
  type SocketGateEvent,
  type SocketGateExposure,
  type SocketGateState,
} from './socket-gate-machine.js'

function isAuthProcedure(path: readonly string[]): boolean {
  return AUTH_PROCEDURE_PATHS.includes(`${RPC_PREFIX}/${path.join('/')}`)
}

export function rpcSocketGate(
  trust: ConnectionTrust,
  socket: {readonly connectUrl: string; readonly show: ShowPage},
): RpcSocketGate {
  const offered = connectToken(socket.connectUrl)
  const held: {state: SocketGateState} = {state: socketGateStart}
  const exposed = (): SocketGateExposure => socketGateExposure(held.state)
  const unwatch = trust.unauthorized.watch(() => exposed().unauthorized)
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
      if (offered !== '') admit(offered)
    },
    present: (frame) => {
      if (frame.token !== undefined) admit(frame.token)
      if (frame.page !== undefined) apply({type: 'presented', tab: frame.page})
    },
    close: () => {
      apply({type: 'closed'})
      unwatch()
    },
  }
}
