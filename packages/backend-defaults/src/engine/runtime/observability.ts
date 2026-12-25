import {runWithProvider} from '../lib/engine-env.js'
import type {Tracer} from '../../ai.js'
import {Global} from '@conciv/backend-app-api'
import {Observability} from '../../index.js'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Config, ConfigProvider, Effect, Layer, ManagedRuntime, Option, type Context} from 'effect'
import corePackage from '../../../package.json' with {type: 'json'}
import {provideGlobalRoots} from './plugin-runtime.js'
import type {DrainContext} from 'evlog'
import type {EffectiveLogs, Retention} from '@conciv/types/config-types'
import {type LogSettings} from '@internal/log/server'
import type {Interface as LogStoreInterface} from '../../util/observability/log-store.js'
import {Log} from '@internal/log'

const OtlpExporterConfig = Config.all({
  endpoint: Config.option(Config.String('OTEL_EXPORTER_OTLP_ENDPOINT')),
  headers: Config.option(Config.String('OTEL_EXPORTER_OTLP_HEADERS')),
})

function provideObservability(input: ObservabilityInput) {
  return Layer.unwrap(
    OtlpExporterConfig.pipe(
      Effect.map(({endpoint, headers}) =>
        Observability.layer(
          {
            endpoint: Option.getOrUndefined(endpoint),
            headers: Option.getOrUndefined(headers),
            version: corePackage.version,
            instance: input.engineId,
          },
          input.logs,
          input.logRetention,
          input.logDrain,
        ),
      ),
    ),
  ).pipe(Layer.provide(ConfigProvider.layer(input.configProvider)), Layer.orDie)
}

function machineRoots(home: string, fallback: string) {
  return provideGlobalRoots(home).pipe(
    Layer.catchCause((cause) =>
      Layer.unwrap(
        Log.error("[core] the plugin host's folders could not be made, using the fallback folder", {
          home,
          fallback,
          cause,
        }).pipe(Effect.as(provideGlobalRoots(fallback))),
      ),
    ),
    Layer.provide(NodeFileSystem.layer),
  )
}

export type ObservabilityInput = {
  home: string
  fallbackRoots: string
  configProvider: ConfigProvider.ConfigProvider
  engineId: string
  logs?: EffectiveLogs
  logRetention?: Retention
  logDrain?: (context: DrainContext) => void
}

function observabilityLayer(input: ObservabilityInput) {
  return provideObservability(input).pipe(Layer.provideMerge(machineRoots(input.home, input.fallbackRoots)))
}

type ObservabilityServices = Global.Interface | LogSettings.Interface | LogStoreInterface

export type EngineObservability = {
  context: Context.Context<ObservabilityServices>
  tracer: Tracer | undefined
  dispose: () => Promise<void>
  disposeEffect: Effect.Effect<void>
}

export function startObservability(input: ObservabilityInput): Promise<EngineObservability> {
  return runWithProvider(input.configProvider, openObservability(input))
}
export const openObservability = Effect.fn('Engine.startObservability')(function* (input: ObservabilityInput) {
  const runtime = ManagedRuntime.make(observabilityLayer(input))
  return yield* Effect.gen(function* () {
    const context = yield* runtime.contextEffect
    const tracer = yield* Observability.tracer.pipe(Effect.provide(context))
    return {context, tracer, dispose: runtime.dispose, disposeEffect: runtime.disposeEffect}
  }).pipe(Effect.onError(() => runtime.disposeEffect))
})
