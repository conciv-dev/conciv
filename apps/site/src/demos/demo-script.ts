import type {Driver} from '@conciv/simulation/driver'
import type {UiClient} from '@conciv/simulation/frontend'

export type Demo = {readonly driver: Driver; readonly ui: UiClient; readonly signal: AbortSignal}

export type DemoScript = {
  readonly title: string
  readonly session: string
  readonly asks: readonly string[]
  readonly play: (demo: Demo) => Promise<void>
}
