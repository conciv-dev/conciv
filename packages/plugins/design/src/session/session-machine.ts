export * as DesignSessionMachine from './session-machine.js'
import {omit} from 'es-toolkit'
import type {Round} from '../model/check.js'
import type {IdTree, Mapping} from '../check/id-tree-machine.js'
import type {Bitmap} from '../raster/raster-machine.js'
import type {Transition} from '../machine-driver.js'

export type FrameMemory = {
  readonly key: string
  readonly designId: string
  readonly width: number
  readonly height: number
  readonly route: string | null
}

export type FrameCheck = {
  readonly rounds: readonly Round[]
  readonly ids: IdTree | null
  readonly mapping: Mapping
  readonly live: Bitmap | null
  readonly streak: number
}

export const EMPTY_CHECK: FrameCheck = {rounds: [], ids: null, mapping: {}, live: null, streak: 0}

export type SetMemory = {
  readonly frames: readonly string[]
  readonly designIds: readonly string[]
  readonly checks: Readonly<Record<string, FrameCheck>>
}

export type SessionMemory = {
  readonly frames: Readonly<Record<string, FrameMemory>>
  readonly sets: Readonly<Record<string, SetMemory>>
}

export type State = {readonly sessions: Readonly<Record<string, SessionMemory>>}

export type Event =
  | {readonly type: 'read'; readonly sessionId: string; readonly frames: readonly FrameMemory[]}
  | {
      readonly type: 'frame.checked'
      readonly sessionId: string
      readonly setKey: string
      readonly frame: string
      readonly check: FrameCheck
    }
  | {readonly type: 'set.opened'; readonly sessionId: string; readonly setKey: string; readonly memory: SetMemory}
  | {readonly type: 'ended'; readonly sessionId: string}

export type Effect = {readonly type: 'restarted'; readonly setKeys: readonly string[]}

export type CheckGate =
  | {
      readonly type: 'ready'
      readonly setKey: string
      readonly frames: readonly FrameMemory[]
      readonly memory: SetMemory
    }
  | {readonly type: 'unread'; readonly missing: readonly string[]}
  | {readonly type: 'empty'}

export const initial: State = {sessions: {}}

const EMPTY_SESSION: SessionMemory = {frames: {}, sets: {}}

export function setKey(keys: readonly string[]): string {
  return keys.toSorted().join('|')
}

function session(state: State, sessionId: string): SessionMemory {
  return state.sessions[sessionId] ?? EMPTY_SESSION
}

function withSession(state: State, sessionId: string, memory: SessionMemory): State {
  return {sessions: {...state.sessions, [sessionId]: memory}}
}

export function transition(state: State, event: Event): Transition<State, Effect> {
  if (event.type === 'ended') return {state: {sessions: omit(state.sessions, [event.sessionId])}, effects: []}
  const memory = session(state, event.sessionId)
  if (event.type === 'read') {
    const frames = {...memory.frames, ...Object.fromEntries(event.frames.map((frame) => [frame.key, frame]))}
    const changed = Object.entries(memory.sets).flatMap(([key, set]) => {
      const now = set.frames.map((frame) => frames[frame]?.designId ?? '')
      return now.join('|') === set.designIds.join('|') ? [] : [key]
    })
    const sets = Object.fromEntries(
      Object.entries(memory.sets).map(([key, set]) => [
        key,
        changed.includes(key)
          ? {...set, designIds: set.frames.map((frame) => frames[frame]?.designId ?? ''), checks: {}}
          : set,
      ]),
    )
    return {
      state: withSession(state, event.sessionId, {frames, sets}),
      effects: changed.length === 0 ? [] : [{type: 'restarted', setKeys: changed}],
    }
  }
  if (event.type === 'set.opened') {
    if (memory.sets[event.setKey] !== undefined) return {state, effects: []}
    return {
      state: withSession(state, event.sessionId, {...memory, sets: {...memory.sets, [event.setKey]: event.memory}}),
      effects: [],
    }
  }
  const set = memory.sets[event.setKey]
  if (set === undefined) return {state, effects: []}
  const next: SetMemory = {...set, checks: {...set.checks, [event.frame]: event.check}}
  return {
    state: withSession(state, event.sessionId, {...memory, sets: {...memory.sets, [event.setKey]: next}}),
    effects: [],
  }
}

export function gateCheck(state: State, sessionId: string, keys: readonly string[]): CheckGate {
  const memory = session(state, sessionId)
  const wanted = keys.length === 0 ? Object.keys(memory.frames) : keys
  if (wanted.length === 0) return {type: 'empty'}
  const missing = wanted.filter((key) => memory.frames[key] === undefined)
  if (missing.length > 0) return {type: 'unread', missing}
  const frames = wanted.flatMap((key) => {
    const frame = memory.frames[key]
    return frame === undefined ? [] : [frame]
  })
  const key = setKey(wanted)
  const designIds = frames.map((frame) => frame.designId)
  return {
    type: 'ready',
    setKey: key,
    frames: frames.toSorted((a, b) => a.width - b.width),
    memory: memory.sets[key] ?? {frames: wanted, designIds, checks: {}},
  }
}

export function restartNote(effects: readonly Effect[]): string | null {
  return effects.some((effect) => effect.type === 'restarted')
    ? 'the design changed in Figma since the last check; progress starts again'
    : null
}

export function frameCheck(state: State, sessionId: string, set: string, frame: string): FrameCheck {
  return state.sessions[sessionId]?.sets[set]?.checks[frame] ?? EMPTY_CHECK
}
