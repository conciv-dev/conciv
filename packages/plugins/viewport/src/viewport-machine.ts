export * as ViewportMachine from './viewport-machine.js'
import type {Size} from './rpc.js'

export type ErrorCode = 'NO_RUNTIME' | 'SIZE_REFUSED' | 'APPLY_FAILED' | 'PAGE'

export type State =
  | {readonly status: 'off'; readonly attempt: number}
  | {readonly status: 'applying'; readonly attempt: number; readonly size: Size}
  | {readonly status: 'on'; readonly attempt: number; readonly size: Size}
  | {readonly status: 'clearing'; readonly attempt: number; readonly size: Size}
  | {readonly status: 'disposed'; readonly attempt: number}

export type Event =
  | {readonly type: 'requested'; readonly size: Size | null}
  | {readonly type: 'applied'; readonly attempt: number; readonly size: Size | null}
  | {readonly type: 'failed'; readonly attempt: number; readonly error: ErrorCode}
  | {readonly type: 'disposed'}

type Effect =
  | {readonly type: 'apply'; readonly attempt: number; readonly size: Size}
  | {readonly type: 'clear'; readonly attempt: number}
  | {readonly type: 'report-failed'; readonly error: ErrorCode}

type Transition = {readonly state: State; readonly effects: readonly Effect[]}

export const initial: State = {status: 'off', attempt: 0}

export function transition(state: State, event: Event): Transition {
  if (state.status === 'disposed') return {state, effects: []}
  if (event.type === 'disposed') return {state: {status: 'disposed', attempt: state.attempt}, effects: []}

  if (event.type === 'requested') {
    const attempt = state.attempt + 1
    if (event.size !== null)
      return {
        state: {status: 'applying', attempt, size: event.size},
        effects: [{type: 'apply', attempt, size: event.size}],
      }
    if (state.status === 'off') return {state, effects: []}
    return {state: {status: 'clearing', attempt, size: state.size}, effects: [{type: 'clear', attempt}]}
  }

  const pending = state.status === 'applying' || state.status === 'clearing'
  if (!pending || state.attempt !== event.attempt) return {state, effects: []}

  const off: State = {status: 'off', attempt: state.attempt}
  if (event.type === 'failed') {
    const reported: readonly Effect[] = [{type: 'report-failed', error: event.error}]
    if (state.status === 'clearing')
      return {state: {status: 'on', attempt: state.attempt, size: state.size}, effects: reported}
    return {state: off, effects: reported}
  }
  if (event.size === null) return {state: off, effects: []}
  return {state: {status: 'on', attempt: state.attempt, size: event.size}, effects: []}
}
