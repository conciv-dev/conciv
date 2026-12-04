import {useTransition, type Accessor} from 'solid-js'
import {createStore, produce, type SetStoreFunction} from 'solid-js/store'
import {isEqual} from 'es-toolkit'
import type {EventLevel} from '@conciv/protocol'
import type {Range, RunStatus} from './rpc.js'

export type Section = 'Overview' | 'Logs' | 'Runs' | 'Sessions'

export const EVENT_LEVELS: readonly EventLevel[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal']

export type LogSourceChoice = 'all' | 'engine' | 'client'

export type LogFilters = {
  levels: EventLevel[]
  source: LogSourceChoice
  text: string
  range: Range
  engineCalls: boolean
}

export type RunFilters = {statuses: RunStatus[]; range: Range}

export type Filters = {overview: {range: Range}; logs: LogFilters; runs: RunFilters}

export type ViewState = {
  section: Section
  chosen: Filters
  applied: Filters
  logs: {draft: string; live: boolean; opened: string | undefined}
  sessions: {opened: string | undefined}
}

export type View = {readonly state: ViewState; readonly set: SetStoreFunction<ViewState>}

export const DEFAULT_FILTERS: Filters = {
  overview: {range: '24h'},
  logs: {levels: [], source: 'all', text: '', range: '24h', engineCalls: false},
  runs: {statuses: [], range: '24h'},
}

export function createView(): View {
  const [state, set] = createStore<ViewState>({
    section: 'Overview',
    chosen: structuredClone(DEFAULT_FILTERS),
    applied: structuredClone(DEFAULT_FILTERS),
    logs: {draft: '', live: false, opened: undefined},
    sessions: {opened: undefined},
  })
  return {state, set}
}

type Refilter = <Key extends keyof Filters>(section: Key, change: Partial<Filters[Key]>) => void

type Refiltering = {
  readonly pending: Accessor<boolean>
  readonly start: (change: () => void) => Promise<void>
  readonly refilter: Refilter
}

export function useRefilter(view: () => View): Refiltering {
  const [pending, start] = useTransition()
  const refilter: Refilter = (section, change) => {
    const write = (filters: Filters): void => {
      Object.assign(filters[section], structuredClone(change))
    }
    const set = view().set
    set('chosen', produce(write))
    void start(() => set('applied', produce(write)))
  }
  return {pending, start, refilter}
}

export function isFiltered(view: View, section: keyof Filters): boolean {
  return !isEqual(view.state.applied[section], DEFAULT_FILTERS[section])
}

export function toggled<T>(values: readonly T[], value: T, on: boolean): T[] {
  return on ? [...values, value] : values.filter((entry) => entry !== value)
}
