import {createStore, type SetStoreFunction} from 'solid-js/store'
import type {Range} from './format.js'

export type Section = 'Overview' | 'Logs' | 'Runs' | 'Sessions' | 'Jobs'

export type EventLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'
export const EVENT_LEVELS: readonly EventLevel[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal']

export type RunStatus = 'running' | 'interrupted' | 'completed' | 'failed' | 'aborted'
export const RUN_STATUSES: readonly RunStatus[] = ['running', 'interrupted', 'completed', 'failed', 'aborted']

export type LogSourceChoice = 'all' | 'engine' | 'client'

export type ViewState = {
  section: Section
  overview: {range: Range}
  logs: {
    levels: EventLevel[]
    source: LogSourceChoice
    draft: string
    text: string
    range: Range
    live: boolean
    engineCalls: boolean
    opened: string | undefined
  }
  runs: {statuses: RunStatus[]; range: Range}
}

export type View = {readonly state: ViewState; readonly set: SetStoreFunction<ViewState>}

export function createView(): View {
  const [state, set] = createStore<ViewState>({
    section: 'Overview',
    overview: {range: '24h'},
    logs: {
      levels: [],
      source: 'all',
      draft: '',
      text: '',
      range: '24h',
      live: false,
      engineCalls: false,
      opened: undefined,
    },
    runs: {statuses: [], range: '24h'},
  })
  return {state, set}
}

export function toggled<T>(values: readonly T[], value: T, on: boolean): T[] {
  return on ? [...values, value] : values.filter((entry) => entry !== value)
}
