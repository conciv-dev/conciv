import {type ConfigProvider, Effect} from 'effect'
import type {App, Replacements} from '@conciv/simulation/backend'

import {engineRuntimeErrors, engineErrors, catalogError, causeFrom} from '@conciv/errors'
export type SimulationParts = Pick<Replacements, 'httpClient' | 'plugins'>

export type Simulation = Replacements & {close: () => Promise<void>}

export type StartSimulation = (app: App, configProvider: ConfigProvider.ConfigProvider) => Promise<Simulation>

export const openSimulation = (start: StartSimulation, app: App, provider: ConfigProvider.ConfigProvider) =>
  Effect.tryPromise({
    try: () => start(app, provider),
    catch: (cause) => catalogError(cause) ?? engineRuntimeErrors.SIMULATION_START_FAILED(causeFrom(cause)),
  })

export const closeSimulation = (simulation: Simulation) =>
  Effect.tryPromise({
    try: () => simulation.close(),
    catch: (cause) => catalogError(cause) ?? engineErrors.SHUTDOWN_STEP_FAILED(causeFrom(cause)),
  })
