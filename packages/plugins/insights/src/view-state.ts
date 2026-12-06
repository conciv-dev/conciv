import {useTransition, type Accessor} from 'solid-js'
import {createStore, produce, type SetStoreFunction} from 'solid-js/store'
import {isEqual} from 'es-toolkit'
import type {EventLevel} from '@conciv/protocol'
import type {LogRow} from './insights-data.js'
import type {Range, Run, RunStatus} from './rpc.js'

export type Section = 'Overview' | 'Logs' | 'Runs' | 'Sessions'

export const EVENT_LEVELS: readonly EventLevel[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal']

export type LogSourceChoice = 'all' | 'engine' | 'client'

export type LogFilters = {
  levels: EventLevel[]
  source: LogSourceChoice
  service: string
  text: string
  range: Range
  plumbing: boolean
}

export type RunFilters = {statuses: RunStatus[]; range: Range}

export type Filters = {overview: {range: Range}; logs: LogFilters; runs: RunFilters}

export type Target =
  | {readonly kind: 'log'; readonly row: LogRow; readonly count: number}
  | {readonly kind: 'run'; readonly run: Run}
  | {readonly kind: 'session'; readonly id: string}

export type Step = {
  readonly target: Target
  readonly list: readonly Target[]
  readonly focus: 'open' | 'title' | 'stay'
}

export type DetailsSection = 'logs' | 'runs' | 'sessions'

export type ViewState = {
  section: Section
  chosen: Filters
  applied: Filters
  logs: {draft: string; live: boolean}
  details: Record<DetailsSection, Step[]>
}

export type View = {readonly state: ViewState; readonly set: SetStoreFunction<ViewState>}

export const DEFAULT_FILTERS: Filters = {
  overview: {range: '24h'},
  logs: {levels: [], source: 'all', service: '', text: '', range: '24h', plumbing: false},
  runs: {statuses: [], range: '24h'},
}

export function createView(): View {
  const [state, set] = createStore<ViewState>({
    section: 'Overview',
    chosen: structuredClone(DEFAULT_FILTERS),
    applied: structuredClone(DEFAULT_FILTERS),
    logs: {draft: '', live: false},
    details: {logs: [], runs: [], sessions: []},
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

export function readTargetKey(target: Target): string {
  if (target.kind === 'log') return target.row.id
  if (target.kind === 'run') return target.run.runId
  return target.id
}

export function showLogsMatching(view: View, text: string): void {
  view.set('chosen', 'logs', 'text', text)
  view.set('applied', 'logs', 'text', text)
  view.set('logs', 'draft', text)
  view.set('section', 'Logs')
}
