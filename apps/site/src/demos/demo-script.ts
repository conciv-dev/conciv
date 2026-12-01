import type {Driver} from '@conciv/simulation/driver'
import type {UiClient} from '@conciv/simulation/frontend'
import type {PlaygroundLabels, PlaygroundStatId} from '@/playground/script'

export type Demo = {
  readonly driver: Driver
  readonly ui: UiClient
  readonly signal: AbortSignal
  readonly step: (label: string) => Promise<void>
}

export type DemoScript = {
  readonly title: string
  readonly notes: {readonly app: string; readonly panel: string}
  readonly labels?: PlaygroundLabels
  readonly stats: readonly [PlaygroundStatId, PlaygroundStatId, PlaygroundStatId, PlaygroundStatId]
  readonly turns: number
  readonly tools: number
  readonly steps: Readonly<Record<string, string>>
  readonly stages: readonly string[]
  readonly caption?: string
  readonly asks: readonly string[]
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
