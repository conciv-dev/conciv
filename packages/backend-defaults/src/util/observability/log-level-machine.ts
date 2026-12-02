import type {LogLevel} from '@conciv/types/config-types'

export type Levels = {readonly engine: LogLevel; readonly widget: LogLevel}

export type LevelScope = 'engine' | 'widget' | 'all'

export type LogLevelState = {readonly saved: LogLevel; readonly levels: Levels}

export type LogLevelEvent =
  | {readonly type: 'settingChanged'; readonly level: LogLevel}
  | {readonly type: 'saved'; readonly level: LogLevel; readonly scope: LevelScope}
  | {readonly type: 'overridden'; readonly level: LogLevel; readonly scope: LevelScope}

export function createLogLevelState(level: LogLevel): LogLevelState {
  return {saved: level, levels: {engine: level, widget: level}}
}

export function transitionLogLevel(state: LogLevelState, event: LogLevelEvent): LogLevelState {
  if (event.type === 'settingChanged') {
    if (event.level === state.saved) return state
    return createLogLevelState(event.level)
  }
  if (event.type === 'saved') return {saved: event.level, levels: apply(state.levels, event.level, event.scope)}
  return {...state, levels: apply(state.levels, event.level, event.scope)}
}

function apply(levels: Levels, level: LogLevel, scope: LevelScope): Levels {
  if (scope === 'all') return {engine: level, widget: level}
  return {...levels, [scope]: level}
}
