export * as WhiteboardDrainMachine from './drain-machine.js'
import {keyBy, mapValues, omit} from 'es-toolkit'
import type {PendingRow} from './rows.js'

const REMOVE_TRIES = 3

type DrainPhase =
  | {readonly phase: 'claiming' | 'running'; readonly attempt: number; readonly row: PendingRow}
  | {readonly phase: 'removing'; readonly attempt: number; readonly row: PendingRow; readonly tries: number}
  | {readonly phase: 'unremoved'; readonly row: PendingRow; readonly tries: number}
  | {readonly phase: 'done'}

export type DrainState =
  | {readonly status: 'active'; readonly nextAttempt: number; readonly rows: Readonly<Record<string, DrainPhase>>}
  | {readonly status: 'disposed'}

export type DrainEvent =
  | {readonly type: 'seen'; readonly rows: readonly PendingRow[]}
  | {readonly type: 'claimed'; readonly id: string; readonly attempt: number; readonly claimed: boolean}
  | {readonly type: 'ran'; readonly id: string; readonly attempt: number}
  | {readonly type: 'removed'; readonly id: string; readonly attempt: number}
  | {readonly type: 'removeFailed'; readonly id: string; readonly attempt: number}
  | {readonly type: 'disposed'}

export type DrainEffect = {
  readonly type: 'claim' | 'run' | 'remove'
  readonly attempt: number
  readonly row: PendingRow
}

type DrainTransition = {readonly state: DrainState; readonly effects: readonly DrainEffect[]}

type ActiveDrain = Extract<DrainState, {readonly status: 'active'}>

export function startDrain(): DrainTransition {
  return {state: {status: 'active', nextAttempt: 0, rows: {}}, effects: []}
}

function restarts(state: ActiveDrain, row: PendingRow): DrainEffect['type'] | undefined {
  const current = state.rows[row.id]
  if (current === undefined) return 'claim'
  return current.phase === 'unremoved' ? 'remove' : undefined
}

function started(state: ActiveDrain, effect: DrainEffect): DrainPhase {
  const current = state.rows[effect.row.id]
  if (effect.type === 'claim') return {phase: 'claiming', attempt: effect.attempt, row: effect.row}
  const tries = current?.phase === 'unremoved' ? current.tries : 0
  return {phase: 'removing', attempt: effect.attempt, row: effect.row, tries: tries + 1}
}

function see(state: ActiveDrain, rows: readonly PendingRow[]): DrainTransition {
  const effects = rows.flatMap((row, index): DrainEffect[] => {
    const type = restarts(state, row)
    return type === undefined ? [] : [{type, attempt: state.nextAttempt + index, row}]
  })
  if (!effects.length) return {state, effects: []}
  const starting = mapValues(
    keyBy(effects, (effect) => effect.row.id),
    (effect): DrainPhase => started(state, effect),
  )
  return {
    state: {status: 'active', nextAttempt: state.nextAttempt + rows.length, rows: {...state.rows, ...starting}},
    effects,
  }
}

function withRow(state: ActiveDrain, id: string, phase: DrainPhase | undefined): ActiveDrain {
  const rows = omit(state.rows, [id])
  return {...state, rows: phase ? {...rows, [id]: phase} : rows}
}

function advance(
  state: ActiveDrain,
  event: Exclude<DrainEvent, {readonly type: 'seen' | 'disposed'}>,
): DrainTransition {
  const current = state.rows[event.id]
  const expected = {claimed: 'claiming', ran: 'running', removed: 'removing', removeFailed: 'removing'}[event.type]
  if (current === undefined || current.phase === 'done' || current.phase === 'unremoved') return {state, effects: []}
  if (current.phase !== expected || current.attempt !== event.attempt) return {state, effects: []}
  if (event.type === 'claimed' && !event.claimed) return {state: withRow(state, event.id, undefined), effects: []}
  if (current.phase === 'removing') {
    const gaveUp = event.type === 'removed' || current.tries >= REMOVE_TRIES
    const phase: DrainPhase = gaveUp ? {phase: 'done'} : {phase: 'unremoved', row: current.row, tries: current.tries}
    return {state: withRow(state, event.id, phase), effects: []}
  }
  const running = current.phase === 'claiming'
  const next: DrainPhase = running
    ? {phase: 'running', attempt: current.attempt, row: current.row}
    : {phase: 'removing', attempt: current.attempt, row: current.row, tries: 1}
  return {
    state: withRow(state, event.id, next),
    effects: [{type: running ? 'run' : 'remove', attempt: current.attempt, row: current.row}],
  }
}

export function transitionDrain(state: DrainState, event: DrainEvent): DrainTransition {
  if (state.status === 'disposed') return {state, effects: []}
  if (event.type === 'disposed') return {state: {status: 'disposed'}, effects: []}
  if (event.type === 'seen') return see(state, event.rows)
  return advance(state, event)
}
