import {Match} from 'effect'
import type {BrowserTab} from '@conciv/protocol/schema/browser-tab'

export type SocketGateState = {
  readonly phase: 'connecting' | 'open' | 'closed'
  readonly trusted: boolean
  readonly page: BrowserTab | undefined
}

export type SocketGateEvent =
  | {readonly type: 'opened'}
  | {readonly type: 'admitted'}
  | {readonly type: 'presented'; readonly page: BrowserTab | undefined}
  | {readonly type: 'closed'}

export type SocketGateExposure = {
  readonly shows: BrowserTab | undefined
  readonly unauthorized: BrowserTab | undefined
  readonly holds: boolean
}

export const socketGateStart: SocketGateState = {phase: 'connecting', trusted: false, page: undefined}

export function transitionSocketGate(state: SocketGateState, event: SocketGateEvent): SocketGateState {
  return Match.value(event).pipe(
    Match.discriminatorsExhaustive('type')({
      opened: () => (state.phase === 'connecting' ? {...state, phase: 'open' as const} : state),
      admitted: () => (state.phase === 'open' && !state.trusted ? {...state, trusted: true} : state),
      presented: ({page}) =>
        state.phase === 'closed' || page === undefined || page === state.page ? state : {...state, page},
      closed: () => (state.phase === 'closed' ? state : {...state, phase: 'closed' as const}),
    }),
  )
}

export function socketGateExposure(state: SocketGateState): SocketGateExposure {
  const page = state.phase === 'closed' ? undefined : state.page
  return {
    shows: state.trusted ? page : undefined,
    unauthorized: state.trusted ? undefined : page,
    holds: state.phase !== 'closed' && state.trusted,
  }
}
