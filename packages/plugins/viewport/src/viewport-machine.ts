export * as ViewportMachine from './viewport-machine.js'
import type {Size} from './rpc.js'

export type ErrorCode = 'NO_RUNTIME' | 'SIZE_REFUSED' | 'APPLY_FAILED' | 'PAGE'

export type State =
  | {readonly status: 'off'}
  | {readonly status: 'on'; readonly size: Size}
  | {readonly status: 'disposed'}

export type Event =
  | {readonly type: 'requested'; readonly size: Size | null}
  | {readonly type: 'failed'; readonly error: ErrorCode}
  | {readonly type: 'disposed'}

type Effect =
  | {readonly type: 'apply'; readonly size: Size}
  | {readonly type: 'clear'}
  | {readonly type: 'report-failed'; readonly error: ErrorCode}

type Transition = {readonly state: State; readonly effects: readonly Effect[]}

const OFF: State = {status: 'off'}

export const initial: State = OFF

export function transition(state: State, event: Event): Transition {
  if (state.status === 'disposed') return {state, effects: []}
  if (event.type === 'disposed') return {state: {status: 'disposed'}, effects: []}
  if (event.type === 'failed') return {state: OFF, effects: [{type: 'report-failed', error: event.error}]}
  if (event.size !== null)
    return {state: {status: 'on', size: event.size}, effects: [{type: 'apply', size: event.size}]}
  if (state.status === 'off') return {state, effects: []}
  return {state: OFF, effects: [{type: 'clear'}]}
}
