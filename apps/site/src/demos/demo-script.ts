import type {Driver} from '@conciv/simulation/driver'
import type {UiClient} from '@conciv/simulation/frontend'
import type {PlaygroundLabels} from './demo-host'
import type {TestRunEvent, RunResult} from './test-runner'

export type DemoStatId = 'turn' | 'step' | 'tools' | 'pageChanges' | 'time'

export type Demo = {
  readonly driver: Driver
  readonly ui: UiClient
  readonly signal: AbortSignal
  readonly step: (label: string) => Promise<void>
  readonly mark: (label: string) => void
  readonly settled: () => Promise<void>
  readonly act: <T>(run: () => Promise<T>) => Promise<T>
}

export type DemoEmit = (type: `rpc.${string}`, data: Record<string, unknown>) => void

export type DemoServices = {
  readonly tools?: Readonly<Record<string, {readonly result: unknown; readonly ask?: string}>>
  readonly widgetPlugins?: readonly ('project-version' | 'shelf')[]
  readonly testRun?: {readonly events: readonly TestRunEvent[]; readonly result: RunResult}
}

export type DemoScript = {
  readonly title: string
  readonly notes: {readonly app: string; readonly panel: string}
  readonly labels?: PlaygroundLabels
  readonly screen: 'panel' | 'quick'
  readonly stats: readonly [DemoStatId, DemoStatId, DemoStatId, DemoStatId]
  readonly turns: number
  readonly tools: number
  readonly stages: readonly string[]
  readonly asks: readonly string[]
  readonly services?: DemoServices
  readonly play: (demo: Demo) => Promise<void>
}

export type DemoProgress = {
  readonly turn: number
  readonly turns: number
  readonly step: string | undefined
  readonly tools: number
  readonly toolsTotal: number
  readonly pageChanges: number
  readonly ended: boolean
}
