import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Config, ConfigProvider, Effect, Exit, Layer, Scope, type FileSystem} from 'effect'
import {evlogLoggerLayer, type EvlogWrite} from '@internal/log'
import type {HttpClient} from 'effect/http'
import type {Plugin, Services} from '@conciv/backend-plugin-api/effect/plugin'
import type {HarnessAdapter} from '@conciv/harness'
import * as DriveManifest from '../manifest.js'
import * as SimulationNetwork from './network.js'
import {ENGINE_HARNESS, scriptedHarness} from './scripted-harness.js'
import {refusedHarness, simulatedHarness} from './simulated-harness.js'
import * as SimulatedProvider from './simulated-provider.js'
import {widgetDrivePlugin} from './simulated-ui.js'

const UNDRIVEN = 'the simulation has no driver: CONCIV_DRIVE is not set, so every model call is refused'

export type App = {
  readonly version: string
  readonly directory: string
  readonly harness?: HarnessAdapter
  readonly harnesses?: readonly HarnessAdapter[]
}

export type Replacements = {
  readonly harness: HarnessAdapter
  readonly harnesses: readonly HarnessAdapter[] | undefined
  readonly httpClient: Layer.Layer<HttpClient.HttpClient>
  readonly plugins: readonly Plugin<Services>[]
}

function replaced(
  app: App,
  answer: (harness: HarnessAdapter) => HarnessAdapter,
  plugins: readonly Plugin<Services>[],
): Replacements {
  return {
    harness: answer(app.harness ?? scriptedHarness(ENGINE_HARNESS, app.directory)),
    harnesses: app.harnesses?.map(answer),
    httpClient: SimulationNetwork.layer([]),
    plugins,
  }
}

export const simulationReplacements: (
  app: App,
  write: EvlogWrite,
) => Effect.Effect<Replacements, Error, FileSystem.FileSystem | Scope.Scope> = Effect.fn('Simulation.replacements')(
  function* (app: App, write: EvlogWrite) {
    const drive = yield* Config.String('CONCIV_DRIVE').pipe(Config.withDefault(undefined))
    if (!drive) return replaced(app, refusedHarness(UNDRIVEN), [])
    const manifest = yield* DriveManifest.resolve()
    const driven = yield* SimulatedProvider.drive({endpoint: manifest.endpoints.backend, version: app.version, write})
    return replaced(app, simulatedHarness(driven.provider), [
      driven.plugin,
      widgetDrivePlugin({endpoint: manifest.endpoints.ui, version: app.version, write}),
    ])
  },
)

export type Simulation = Replacements & {readonly close: () => Promise<void>}

export async function startSimulation(
  app: App,
  configProvider: ConfigProvider.ConfigProvider,
  write: EvlogWrite,
): Promise<Simulation> {
  const scope = Effect.runSync(Scope.make())
  const close = (): Promise<void> => Effect.runPromise(Scope.close(scope, Exit.void))
  const services = Layer.mergeAll(
    NodeFileSystem.layer,
    ConfigProvider.layer(configProvider),
    evlogLoggerLayer({}, write),
  )
  const replacements = await Effect.runPromise(
    simulationReplacements(app, write).pipe(Scope.provide(scope), Effect.provide(services)),
  ).catch(async (error: unknown) => {
    await close()
    throw error
  })
  return {...replacements, close}
}
