import {createBackend, type BackendOptions, type Engine} from '@conciv/backend-defaults/backend'
import {builtins as pageEngineBuiltins} from '@internal/plugin-page/engine-builtins'
import type {StartSimulation} from '@conciv/backend-defaults/backend'

export type {Engine, LoginAnnouncement, PortRequest} from '@conciv/backend-defaults/backend'

export type StartOpts = Omit<BackendOptions, 'simulation' | 'plugins'>

const startSimulation: StartSimulation = async (app, configProvider, write) =>
  (await import('@conciv/simulation/backend')).startSimulation(app, configProvider, write)

export function start(opts: StartOpts): Promise<Engine> {
  return createBackend({
    ...opts,
    plugins: [...pageEngineBuiltins],
    simulation: startSimulation,
  })
}
